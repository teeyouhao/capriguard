import type {
  AffectedGoat,
  FarmContext,
  Goat,
  SupervisorAnswer,
  SupervisorIntent,
  SupervisorProvider,
} from "./types.js";

/**
 * RuleBasedSupervisorProvider: deterministic Q&A over database records.
 * Produces STRUCTURED answers (title, summary, points, affectedGoats with
 * confidence from stored predictions) so the chat renders semantics and the
 * 3D scene reacts without parsing text. Screening language only; never
 * invents data.
 */
export class RuleBasedSupervisorProvider implements SupervisorProvider {
  async answer(question: string, ctx: FarmContext): Promise<SupervisorAnswer> {
    const q = question.toLowerCase();
    const at = ctx.summary.generated_at;
    const atSpoken = spokenTime(at);

    const mk = (
      opts: {
        title: string;
        summary: string;
        points?: string[];
        goats: Goat[];
        text: string;
        intent: SupervisorIntent;
        severity: "normal" | "warning" | "critical";
        alertIds?: string[];
        actions?: string[];
        sources?: string[];
      }
    ): SupervisorAnswer => {
      const affected: AffectedGoat[] = opts.goats.map((g) => ({
        goatId: g.goat_id,
        healthStatus: (g.health_status === "critical" ? "critical" : g.health_status === "sick" ? "sick" : "healthy") as AffectedGoat["healthStatus"],
        suspectedCondition: g.suspected_condition,
        confidence: confidenceFor(ctx, g.goat_id),
      }));
      const text = opts.text;
      return {
        title: opts.title,
        summary: opts.summary,
        points: opts.points ?? [],
        affectedGoats: affected,
        recommendedActions: opts.actions ?? [],
        spokenText: toSpoken(text),
        intent: opts.intent,
        severity: opts.severity,
        relatedGoatIds: opts.goats.map((g) => g.goat_id),
        relatedAlertIds: opts.alertIds ?? [],
        text,
        answer: text,
        sources: opts.sources ?? [],
        supported: true,
      };
    };

    // --- goats needing attention / inspect first ---
    if (/(which|what).*(goat|animal).*(attention|inspect|first|worst)|inspect first/.test(q)) {
      const sorted = [...ctx.goats]
        .filter((g) => g.active)
        .sort((a, b) => riskRank(b) - riskRank(a) || (a.last_scan_time ?? "").localeCompare(b.last_scan_time ?? ""));
      const top = sorted.slice(0, 3);
      const critAlerts = ctx.alerts.filter((a) => !a.resolved && a.severity === "critical");
      const text =
        `As of ${atSpoken}, start with the highest-risk goats. ` +
        (top.length
          ? top.map((g) => goatSummary(g)).join("; ")
          : "No goats currently exceed normal thresholds.") +
        (critAlerts.length ? ` There are ${critAlerts.length} critical alerts open.` : "") +
        " Veterinary review is recommended before any treatment decision.";
      const actions = top
        .filter((g) => g.health_status === "critical")
        .map((g) => `Arrange urgent veterinary inspection for ${g.goat_id}.`);
      const critCount = top.filter((g) => g.health_status === "critical").length;
      const sickCount = top.filter((g) => g.health_status === "sick").length;
      return mk({
        title: "Goats requiring attention",
        summary:
          (top.length
            ? `${top.length} goat${top.length === 1 ? "" : "s"} currently need review, highest risk first.`
            : "No goats currently exceed normal thresholds.") +
          (critAlerts.length ? ` ${critAlerts.length} critical alert${critAlerts.length === 1 ? "" : "s"} open.` : ""),
        points: [
          critCount ? `${critCount} goat${critCount === 1 ? " has" : "s have"} critical screening results.` : "",
          sickCount ? `${sickCount} goat${sickCount === 1 ? " is" : "s are"} classified as sick.` : "",
          top.some((g) => g.presence_status === "overdue") ? `${top.filter((g) => g.presence_status === "overdue").length} overdue for a scan.` : "",
          "AI screening results are not diagnoses; veterinary review is recommended.",
        ].filter(Boolean),
        goats: top,
        text,
        intent: top.some((g) => g.health_status === "critical" || g.presence_status === "missing") ? "critical_alert" : "health",
        severity: top.some((g) => g.health_status === "critical" || g.presence_status === "missing") ? "critical" : "warning",
        alertIds: critAlerts.filter((a) => top.some((t) => t.goat_id === a.goat_id)).map((a) => a.alert_id),
        actions: actions.length ? actions : ["Review the flagged goats at the next feeding round."],
        sources: ["alerts", "goats"],
      });
    }

    // --- not scanned recently / missing ---
    if (/not.*scanned|recently|missing|mia/.test(q)) {
      const missing = ctx.goats.filter((g) => g.presence_status === "missing");
      const overdue = ctx.goats.filter((g) => g.presence_status === "overdue");
      const miaAlerts = ctx.alerts.filter((a) => !a.resolved && (String(a.alert_type).toLowerCase() === "mia"));
      const text =
        `As of ${atSpoken}: ${missing.length} goat${missing.length === 1 ? "" : "s"} missing (${listIds(missing)}) and ${overdue.length} overdue (${listIds(overdue)}). ` +
        `Presence is based on the latest RFID-triggered Last Scan per goat. MIA is not proof of theft; it means no scan occurred for at least 12 hours.`;
      return mk({
        title: "Scan activity",
        summary: `${missing.length} goat${missing.length === 1 ? "" : "s"} missing, ${overdue.length} overdue.`,
        points: [
          `Missing: ${listIds(missing)}.`,
          `Overdue: ${listIds(overdue)}.`,
          "MIA is not proof of theft; it means no scan occurred for at least 12 hours.",
        ],
        goats: [...missing, ...overdue],
        text,
        intent: "missing_goat",
        severity: missing.length ? "critical" : "warning",
        alertIds: miaAlerts.map((a) => a.alert_id),
        actions: missing.length ? ["Inspect the enclosure and verify the scanning station."] : ["Encourage overdue goats to visit the station."],
        sources: ["goats", "scan_events"],
      });
    }

    // --- critical alerts ---
    if (/critical alert|show.*alert|alarm/.test(q)) {
      const crit = ctx.alerts.filter((a) => !a.resolved && a.severity === "critical");
      const warn = ctx.alerts.filter((a) => !a.resolved && a.severity === "warning");
      const text =
        `As of ${atSpoken} there are ${crit.length} critical and ${warn.length} warning alerts open. ` +
        (crit.length
          ? crit.map((a) => `${a.alert_id} (${a.goat_id ?? "system"}): ${a.message}`).join(" ")
          : "No critical alerts.");
      const critGoats = ctx.goats.filter((g) => crit.some((a) => a.goat_id === g.goat_id));
      return mk({
        title: "Open alerts",
        summary: `${crit.length} critical and ${warn.length} warning alerts currently open.`,
        points: crit.length
          ? crit.map((a) => `${a.alert_id} (${a.goat_id ?? "system"}): ${a.message}`)
          : ["No critical alerts."],
        goats: critGoats,
        text,
        intent: crit.length ? "critical_alert" : "general",
        severity: crit.length ? "critical" : "normal",
        alertIds: crit.map((a) => a.alert_id),
        actions: crit.map((a) => a.recommended_action).slice(0, 3),
        sources: ["alerts"],
      });
    }

    // --- why is goat X ... / specific goat question ---
    if (/why|classified|reason|tell me about|status of/ .test(q) && /g0\d+/i.test(q)) {
      const id = (q.match(/g0\d+/i) ?? [""])[0].toUpperCase();
      const goat = ctx.goats.find((g) => g.goat_id === id);
      if (!goat) {
        return {
          title: `${id} status`,
          summary: `I have no record for ${id} as of ${atSpoken}.`,
          points: [],
          affectedGoats: [],
          recommendedActions: [],
          spokenText: toSpoken(`I have no record for ${id} as of ${atSpoken}.`),
          intent: "general",
          relatedGoatIds: [],
          relatedAlertIds: [],
          text: `I have no record for ${id} as of ${atSpoken}.`,
          answer: `I have no record for ${id} as of ${atSpoken}.`,
          sources: ["goats"],
          supported: true,
        };
      }
      const alert = ctx.alerts.find((a) => a.goat_id === id && !a.resolved);
      const conf = confidenceFor(ctx, id);
      const text =
        `As of ${atSpoken}, ${id} is presence ${goat.presence_status}, health ${goat.health_status}` +
        (goat.suspected_condition !== "none" ? `, suspected ${label(goat.suspected_condition)} — a screening result, not a diagnosis` : "") +
        (conf ? `, latest screening confidence ${Math.round(conf * 100)} percent` : "") +
        `. Last Scan: ${goat.last_scan_time ? spokenTime(goat.last_scan_time) : "never"}.` +
        (alert ? ` Open alert ${alert.alert_id}: ${alert.message}` : "");
      const intent: SupervisorIntent =
        goat.health_status === "critical" ? "critical_alert" :
        goat.health_status === "sick" ? "health" :
        goat.presence_status === "missing" ? "missing_goat" : "general";
      const severity =
        goat.health_status === "critical" || goat.presence_status === "missing" ? "critical" :
        goat.health_status === "sick" ? "warning" : "normal";
      return mk({
        title: `${id} status`,
        summary: `${id} is ${goat.presence_status} and ${goat.health_status}.`,
        points: [
          goat.suspected_condition !== "none" ? `Suspected ${label(goat.suspected_condition)} — screening result, not a diagnosis.` : "No suspected condition flagged.",
          `Last Scan: ${goat.last_scan_time ? spokenTime(goat.last_scan_time) : "never"}.`,
          alert ? `Open alert ${alert.alert_id}: ${alert.message}` : "No open alerts for this goat.",
        ],
        goats: [goat],
        text,
        intent,
        severity,
        alertIds: alert ? [alert.alert_id] : [],
        actions:
          goat.health_status === "critical" ? [`Arrange urgent veterinary inspection for ${id}.`] :
          goat.health_status === "sick" ? [`Arrange veterinary inspection for ${id}.`] :
          goat.presence_status === "missing" ? ["Inspect the enclosure and verify the scanning station."] :
          ["No action required."],
        sources: ["goats", "scan_events", "alerts"],
      });
    }

    // --- how many present ---
    if (/how many.*(present|goats)|count/.test(q)) {
      const s = ctx.summary;
      const text =
        `As of ${atSpoken}, ${s.presence.present} of ${s.active_goats} active goats are present, ` +
        `${s.presence.overdue} overdue, and ${s.presence.missing} missing.`;
      return mk({
        title: "Herd presence",
        summary: `${s.presence.present} of ${s.active_goats} active goats are present.`,
        points: [
          `${s.presence.overdue} overdue for a scan.`,
          `${s.presence.missing} missing (no scan for 12+ hours).`,
        ],
        goats: ctx.goats.filter((g) => g.presence_status === "missing"),
        text,
        intent: "presence",
        severity: s.presence.missing > 0 ? "warning" : "normal",
        alertIds: [],
        actions: s.presence.missing > 0 ? ["Inspect the missing goat's enclosure."] : [],
        sources: ["farm_summary"],
      });
    }

    // --- low confidence ---
    if (/low confidence|confidence/.test(q)) {
      const flagged = ctx.goats.filter((g) => g.health_status === "unknown" || g.suspected_condition === "unknown");
      const lowConfAlerts = ctx.alerts.filter((a) => !a.resolved && (String(a.alert_type).toLowerCase() === "low_confidence"));
      const text =
        `As of ${atSpoken}, predictions flagged for review due to low confidence: ` +
        (flagged.map((g) => g.goat_id).join(", ") || "none in the current dataset") +
        ". Low-confidence results never overwrite a previous reliable health status.";
      return mk({
        title: "Low-confidence predictions",
        summary: flagged.length
          ? `${flagged.length} prediction${flagged.length === 1 ? "" : "s"} flagged for review.`
          : "No predictions currently flagged.",
        points: [
          flagged.length ? `Flagged goats: ${flagged.map((g) => g.goat_id).join(", ")}.` : "All recent predictions met the confidence threshold.",
          "Low-confidence results never overwrite a previous reliable health status.",
        ],
        goats: flagged,
        text,
        intent: "low_confidence",
        severity: "warning",
        alertIds: lowConfAlerts.map((a) => a.alert_id),
        actions: ["Repeat the flagged scans to obtain a reliable screening result."],
        sources: ["health_predictions"],
      });
    }

    // --- fallback ---
    return {
      title: "Farm supervisor",
      summary: "I answer questions about presence, health screening, alerts and actions.",
      points: [
        'Try: "Which goats require attention?"',
        '"Which goats have not scanned recently?"',
        '"Why was G021 classified as critical?"',
      ],
      affectedGoats: [],
      recommendedActions: [],
      spokenText:
        "I can answer questions about goat presence, health screening status, alerts and actions using recorded farm data. " +
        'Try asking: which goats require attention, or why was a goat classified as critical?',
      intent: "general",
      relatedGoatIds: [],
      relatedAlertIds: [],
      text:
        `I can answer questions about goat presence, health screening status, alerts and actions using recorded farm data (as of ${atSpoken}). ` +
        `Try: "Which goats require attention?", "Which goats have not scanned recently?", or "Why was G021 classified as critical?"`,
      answer:
        `I can answer questions about goat presence, health screening status, alerts and actions using recorded farm data (as of ${atSpoken}). ` +
        `Try: "Which goats require attention?", "Which goats have not scanned recently?", "Why was G014 classified as critical?"`,
      sources: [],
      supported: false,
    };
  }
}

function goatSummary(g: Goat): string {
  let s = `${g.goat_id} (health ${g.health_status}`;
  if (g.suspected_condition !== "none") s += `, suspected ${label(g.suspected_condition)}`;
  if (g.presence_status !== "present") s += `, ${g.presence_status}`;
  s += `; last scan ${g.last_scan_time ? spokenTime(g.last_scan_time) : "never"})`;
  return s;
}

function riskRank(g: Goat): number {
  let r = 0;
  if (g.presence_status === "missing") r += 4;
  if (g.health_status === "critical") r += 3;
  if (g.health_status === "sick" || g.presence_status === "overdue") r += 2;
  if (g.suspected_condition !== "none") r += 1;
  return r;
}

function label(c: string): string {
  return c.replace("_", " ");
}

function listIds(goats: Goat[]): string {
  return goats.map((g) => g.goat_id).join(", ") || "none";
}

function confidenceFor(ctx: FarmContext, goatId: string): number | undefined {
  return ctx.confidences?.[goatId];
}

/** ISO -> "8 PM" style spoken fragment. */
function spokenTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
}

/** Expand digits/percent so speech synthesis reads them naturally. */
export function toSpoken(text: string): string {
  return text
    .replace(/G0(\d)/g, "G0 $1")
    .replace(/(\d+)%/g, (_m, n) => `${n} percent`)
    .replace(/(\d)h (\d+)m/g, "$1 hours $2 minutes")
    .replace(/°C/g, " degrees");
}
