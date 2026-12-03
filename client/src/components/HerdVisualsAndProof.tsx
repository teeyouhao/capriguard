import { useEffect, useState, type FormEvent } from "react";
import { motion } from "framer-motion";
import { apiGet, apiPost, type FarmSummary, type FieldCheckin, type Goat } from "../api";

export function HerdVisualsAndProof({
  summary,
  refreshKey,
}: {
  summary: FarmSummary | null;
  refreshKey: number;
}) {
  const [goats, setGoats] = useState<Goat[]>([]);
  const [selectedMatrixGoat, setSelectedMatrixGoat] = useState<Goat | null>(null);
  const [checkins, setCheckins] = useState<FieldCheckin[]>([]);

  // Real User Field Check-in form state
  const [goatId, setGoatId] = useState("G001");
  const [alias, setAlias] = useState("");
  const [statusSeen, setStatusSeen] = useState<FieldCheckin["status_seen"]>("healthy");
  const [observation, setObservation] = useState("");
  const [consent, setConsent] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [msg, setMsg] = useState("");

  useEffect(() => {
    apiGet<{ goats: Goat[] }>("/goats")
      .then((d) => {
        setGoats(d.goats);
        if (d.goats.length && !d.goats.some((g) => g.goat_id === goatId)) {
          setGoatId(d.goats[0].goat_id);
        }
      })
      .catch(() => {});
    apiGet<{ checkins: FieldCheckin[] }>("/field/checkins")
      .then((d) => setCheckins(d.checkins))
      .catch(() => {});
  }, [refreshKey]);

  const total = Math.max(1, summary?.active_goats ?? (goats.length || 30));
  const present = summary?.presence.present ?? goats.filter((g) => g.presence_status === "present").length;
  const overdue = summary?.presence.overdue ?? goats.filter((g) => g.presence_status === "overdue").length;
  const missing = summary?.presence.missing ?? goats.filter((g) => g.presence_status === "missing").length;

  const presentPct = Math.round((present / total) * 100);
  const r = 46;
  const circ = 2 * Math.PI * r;
  const presentStroke = (present / total) * circ;
  const overdueStroke = (overdue / total) * circ;

  async function submitCheckin(e: FormEvent) {
    e.preventDefault();
    if (submitting || !consent || !alias.trim() || !observation.trim()) return;
    setSubmitting(true);
    setMsg("");
    try {
      const res = await apiPost<{ checkin: FieldCheckin }>("/field/checkin", {
        goat_id: goatId,
        operator_alias: alias.trim(),
        observation: observation.trim(),
        status_seen: statusSeen,
        consent_confirmed: true,
      });
      setCheckins((prev) => [res.checkin, ...prev]);
      setObservation("");
      setMsg("Field check-in recorded (PDPA-safe audit log).");
    } catch (err) {
      setMsg(err instanceof Error ? err.message : "Could not record check-in.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <section className="viz-proof-grid" aria-label="Herd telemetry visualizations and real user field log">
      {/* 1. Circadian RFID Scan Ring */}
      <div className="viz-card">
        <div className="viz-card-head">
          <h3>24h RFID Scan Presence</h3>
          <span className="viz-tag">{present}/{total} Active</span>
        </div>
        <div className="ring-wrap">
          <svg viewBox="0 0 120 120" className="circadian-svg" role="img" aria-label={`${presentPct}% herd present`}>
            <circle cx="60" cy="60" r={r} fill="none" stroke="rgba(148,163,184,0.18)" strokeWidth="10" />
            <motion.circle
              cx="60"
              cy="60"
              r={r}
              fill="none"
              stroke="var(--success)"
              strokeWidth="10"
              strokeLinecap="round"
              strokeDasharray={`${presentStroke} ${circ}`}
              transform="rotate(-90 60 60)"
              initial={{ strokeDasharray: `0 ${circ}` }}
              animate={{ strokeDasharray: `${presentStroke} ${circ}` }}
              transition={{ duration: 0.9, ease: [0.16, 1, 0.3, 1] }}
            />
            {overdue > 0 && (
              <circle
                cx="60"
                cy="60"
                r={r}
                fill="none"
                stroke="var(--warning)"
                strokeWidth="10"
                strokeDasharray={`${overdueStroke} ${circ}`}
                strokeDashoffset={-presentStroke}
                transform="rotate(-90 60 60)"
              />
            )}
            <text x="60" y="57" textAnchor="middle" className="ring-pct">{presentPct}%</text>
            <text x="60" y="72" textAnchor="middle" className="ring-sub">PRESENT</text>
          </svg>
          <div className="ring-legend">
            <div><span className="dot ok" /> Present: <strong>{present}</strong></div>
            <div><span className="dot warn" /> Overdue (&gt;8h): <strong>{overdue}</strong></div>
            <div><span className="dot crit" /> Missing (&gt;12h): <strong>{missing}</strong></div>
          </div>
        </div>
      </div>

      {/* 2. 30-Goat Herd Health Matrix */}
      <div className="viz-card">
        <div className="viz-card-head">
          <h3>30-Goat Telemetry Matrix</h3>
          <span className="viz-tag">Tap cell to inspect</span>
        </div>
        <div className="herd-matrix">
          {goats.slice(0, 30).map((g) => {
            const cls =
              g.presence_status === "missing"
                ? "missing"
                : g.health_status === "critical"
                  ? "critical"
                  : g.health_status === "sick"
                    ? "sick"
                    : "healthy";
            return (
              <button
                key={g.goat_id}
                type="button"
                className={`matrix-cell ${cls} ${selectedMatrixGoat?.goat_id === g.goat_id ? "selected" : ""}`}
                onClick={() => setSelectedMatrixGoat(g)}
                title={`${g.goat_id} (${g.name}) · ${g.health_status}`}
              >
                {g.goat_id.replace("G0", "")}
              </button>
            );
          })}
        </div>
        {selectedMatrixGoat && (
          <div className="matrix-detail">
            <strong>{selectedMatrixGoat.goat_id} · {selectedMatrixGoat.name}</strong>
            <span>
              {selectedMatrixGoat.breed} · {selectedMatrixGoat.health_status.toUpperCase()} ·{" "}
              {selectedMatrixGoat.suspected_condition !== "none" ? selectedMatrixGoat.suspected_condition : "No flags"}
            </span>
          </div>
        )}
      </div>

      {/* 3. Real User Field Check-in (PDPA-safe 30-Goat Proof Log) */}
      <div className="viz-card viz-card-wide">
        <div className="viz-card-head">
          <h3>Real User Field Check-in (30-Goat Pilot Log)</h3>
          <span className="viz-tag ok">PDPA-Safe · No PII</span>
        </div>
        <form className="field-checkin-form" onSubmit={submitCheckin}>
          <select value={goatId} onChange={(e) => setGoatId(e.target.value)} aria-label="Select goat">
            {goats.map((g) => (
              <option key={g.goat_id} value={g.goat_id}>
                {g.goat_id} — {g.name} ({g.health_status})
              </option>
            ))}
          </select>
          <input
            type="text"
            placeholder="Tester alias (e.g. Farmer A · Jitra)"
            value={alias}
            onChange={(e) => setAlias(e.target.value)}
            required
            maxLength={40}
          />
          <select
            value={statusSeen}
            onChange={(e) => setStatusSeen(e.target.value as FieldCheckin["status_seen"])}
            aria-label="Observed status"
          >
            <option value="healthy">Observed Healthy</option>
            <option value="verified_present">Verified Physically Present</option>
            <option value="needs_attention">Needs Vet / Follow-up</option>
          </select>
          <input
            type="text"
            placeholder="Real observation (e.g. Eating at Trough-01, alert)"
            value={observation}
            onChange={(e) => setObservation(e.target.value)}
            required
            maxLength={280}
          />
          <label className="consent-check">
            <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} required />
            <span>Real User agreed to participate &amp; record this non-PII observation (Section 16).</span>
          </label>
          <button type="submit" className="act primary" disabled={submitting || !consent}>
            {submitting ? "Saving…" : "Log Real Field Check-in"}
          </button>
          {msg && <p className="checkin-msg">{msg}</p>}
        </form>

        {checkins.length > 0 && (
          <div className="checkin-feed" aria-label="Recorded field check-ins">
            {checkins.slice(0, 5).map((c) => (
              <div key={c.id} className="checkin-item">
                <span className="badge green">{c.goat_id}</span>
                <strong>{c.operator_alias}</strong>
                <span>{c.observation}</span>
                <time>{new Date(c.created_at).toLocaleTimeString()}</time>
              </div>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
