import { useEffect, useMemo, useState, type FormEvent } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { apiGet, apiPost, type FarmSummary, type FieldCheckin, type Goat } from "../api";
import { GoatBreedBadge, breedTone } from "./GoatBreedBadge";
import { GoatControlCenter } from "./GoatControlCenter";
import { GoatProfile } from "./GoatProfileDrawer";

export function HerdVisualsAndProof({
  summary,
  refreshKey,
}: {
  summary: FarmSummary | null;
  refreshKey: number;
}) {
  const [goats, setGoats] = useState<Goat[]>([]);
  const [localRefresh, setLocalRefresh] = useState(0);
  const [drawerGoatId, setDrawerGoatId] = useState<string | null>(null);
  const [checkins, setCheckins] = useState<FieldCheckin[]>([]);

  // Unified Goats filters (merged from Vault)
  const [q, setQ] = useState("");
  const [healthFilter, setHealthFilter] = useState("");
  const [presenceFilter, setPresenceFilter] = useState("");
  const [breedFilter, setBreedFilter] = useState("");
  const [pregnantOnly, setPregnantOnly] = useState(false);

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
  }, [refreshKey, localRefresh]);

  const filteredGoats = useMemo(() => {
    return goats.filter((g) => {
      if (q) {
        const needle = q.toLowerCase();
        if (
          !g.goat_id.toLowerCase().includes(needle) &&
          !g.name.toLowerCase().includes(needle) &&
          !g.tag_id.toLowerCase().includes(needle)
        ) {
          return false;
        }
      }
      if (healthFilter && g.health_status !== healthFilter) return false;
      if (presenceFilter && g.presence_status !== presenceFilter) return false;
      if (breedFilter && breedTone(g.breed) !== breedFilter) return false;
      if (pregnantOnly && !g.pregnant) return false;
      return true;
    });
  }, [goats, q, healthFilter, presenceFilter, breedFilter, pregnantOnly]);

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
    <>
      <section className="viz-proof-grid" aria-label="Goats directory, telemetry visualizations and real user field log">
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

        {/* 2. Unified "Goats" Card (Matrix + Vault Filters + Breed Gradient Icons) */}
        <div className="viz-card viz-card-goats">
          <div className="viz-card-head">
            <h3>Goats</h3>
            <div className="breed-legend-row">
              <GoatBreedBadge breed="Jamnapari" size={16} showLabel />
              <GoatBreedBadge breed="Blackberry" size={16} showLabel />
              <GoatBreedBadge breed="Jamnapari Mix" size={16} showLabel />
            </div>
          </div>

          <div className="goats-filter-bar">
            <input
              type="search"
              placeholder="Search ID, name or RFID…"
              value={q}
              onChange={(e) => setQ(e.target.value)}
            />
            <select value={healthFilter} onChange={(e) => setHealthFilter(e.target.value)} aria-label="Filter health">
              <option value="">All health</option>
              <option value="healthy">Healthy</option>
              <option value="sick">Sick</option>
              <option value="critical">Critical</option>
            </select>
            <select value={presenceFilter} onChange={(e) => setPresenceFilter(e.target.value)} aria-label="Filter presence">
              <option value="">All presence</option>
              <option value="present">Present</option>
              <option value="overdue">Overdue</option>
              <option value="missing">Missing</option>
            </select>
            <select value={breedFilter} onChange={(e) => setBreedFilter(e.target.value)} aria-label="Filter breed type">
              <option value="">All breeds</option>
              <option value="brown">Brown (Jamnapari)</option>
              <option value="black">Black (Blackberry/Katjang)</option>
              <option value="mixed">Mixed (Crossbreed)</option>
            </select>
            <label className="pregnant-toggle">
              <input type="checkbox" checked={pregnantOnly} onChange={(e) => setPregnantOnly(e.target.checked)} />
              <span>Pregnant Only</span>
            </label>
          </div>

          <div className="herd-matrix">
            {filteredGoats.map((g) => {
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
                  className={`matrix-cell ${cls} ${drawerGoatId === g.goat_id ? "selected" : ""} ${g.pregnant ? "is-pregnant" : ""}`}
                  onClick={() => setDrawerGoatId(g.goat_id)}
                  title={`${g.goat_id} (${g.name}) · ${g.breed}${g.pregnant ? ` · Pregnant ${g.days_pregnant ?? 0}d` : ""}`}
                >
                  <GoatBreedBadge breed={g.breed} size={14} />
                  <span>{g.goat_id.replace("G0", "")}</span>
                  {g.pregnant && <span className="preg-dot" aria-label="Pregnant" />}
                </button>
              );
            })}
            {filteredGoats.length === 0 && <p className="empty" style={{ gridColumn: "1 / -1" }}>No goats match filters.</p>}
          </div>
        </div>

        {/* 3. Goat Control Center (Registry, 150d Gestation AI, Health) */}
        <div className="viz-card-wide">
          <GoatControlCenter
            goats={goats}
            onUpdated={() => setLocalRefresh((k) => k + 1)}
            onSelectGoat={(id) => setDrawerGoatId(id)}
          />
        </div>

        {/* 4. Real User Field Check-in (PDPA-safe 30-Goat Proof Log) */}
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

      {/* Wind-Blow-Out Right-Edge Goat Profile Drawer */}
      <AnimatePresence>
        {drawerGoatId && (
          <motion.div
            key={drawerGoatId}
            className="wind-drawer-shell"
            initial={{ opacity: 0, x: 110, skewX: -8, scale: 0.94, filter: "blur(6px)" }}
            animate={{ opacity: 1, x: 0, skewX: 0, scale: 1, filter: "blur(0px)" }}
            exit={{ opacity: 0, x: 120, skewX: 8, scale: 0.94, filter: "blur(6px)" }}
            transition={{ type: "spring", stiffness: 320, damping: 26 }}
          >
            <GoatProfile
              goatId={drawerGoatId}
              onClose={() => setDrawerGoatId(null)}
              onEdited={() => setLocalRefresh((k) => k + 1)}
            />
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}
