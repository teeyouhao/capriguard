import { useEffect, useMemo, useRef, useState } from "react";
import { motion } from "framer-motion";
import { apiGet, type Alert, type ActionItem, type Goat, type ProofOfLifeRecord, type ScanEvent } from "../api";
import { statusColor, Badge, timeSince } from "../components/ui";
import { GoatProfile as GoatProfileDrawer } from "../components/GoatProfileDrawer";
import { RevealOnce } from "../motion/components";
import { motionTokens, prefersReducedMotion } from "../motion/tokens";

interface History {
  goat: Goat & { version: number };
  effectiveHealthStatus?: string;
  effectiveSuspectedCondition?: string;
  activeHealthOverride?: import("../api").HealthStatusOverride | null;
  healthOverrides?: import("../api").HealthStatusOverride[];
  presenceVerifications?: import("../api").PresenceVerification[];
  audit?: import("../api").AuditEntry[];
  scans: ScanEvent[];
  proof_of_life: ProofOfLifeRecord[];
  alerts: Alert[];
  actions: ActionItem[];
}

export default function VaultTab({ refreshKey }: { refreshKey: number }) {
  const [refreshLocal, setRefreshLocal] = useState(0);
  const [goats, setGoats] = useState<Goat[]>([]);
  const [state, setState] = useState<"loading" | "ready" | "error">("loading");
  const [q, setQ] = useState("");
  const [health, setHealth] = useState("");
  const [presence, setPresence] = useState("");
  const [condition, setCondition] = useState("");
  const [sort, setSort] = useState("severity");
  const [selected, setSelected] = useState<string | null>(null);

  useEffect(() => {
    apiGet<{ goats: Goat[] }>("/goats")
      .then((d) => { setGoats(d.goats); setState("ready"); })
      .catch(() => setState("error"));
  }, [refreshKey]);

  const filtered = useMemo(() => {
    let list = goats;
    if (q) {
      const n = q.toLowerCase();
      list = list.filter((g) => g.goat_id.toLowerCase().includes(n) || g.tag_id.toLowerCase().includes(n));
    }
    if (health) list = list.filter((g) => g.health_status === health);
    if (presence) list = list.filter((g) => g.presence_status === presence);
    if (condition) list = list.filter((g) => g.suspected_condition === condition);
    if (sort === "last_scan") list = [...list].sort((a, b) => (b.last_scan_time ?? "").localeCompare(a.last_scan_time ?? ""));
    else if (sort === "severity") {
      const rank = (g: Goat) =>
        (g.presence_status === "missing" ? 4 : 0) + (g.health_status === "critical" ? 3 : 0) +
        (g.health_status === "sick" ? 2 : 0) + (g.presence_status === "overdue" ? 1 : 0);
      list = [...list].sort((a, b) => rank(b) - rank(a));
    }
    return list;
  }, [goats, q, health, presence, condition, sort]);

  function exportCsv() {
    const header = ["goat_id", "tag_id", "breed", "last_scan_time", "presence_status", "health_status", "suspected_condition"];
    const rows = filtered.map((g) => [g.goat_id, g.tag_id, g.breed, g.last_scan_time, g.presence_status, g.health_status, g.suspected_condition]);
    const csv = [header, ...rows].map((r) => r.map((c) => `"${String(c ?? "")}"`).join(",")).join("\n");
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = "capriguard_vault.csv";
    a.click();
    URL.revokeObjectURL(url);
  }

  if (state === "loading") {
    return (
      <div className="panel">
        <h1 className="page-title">Vault — Goat Management &amp; History</h1>
        <div className="skeleton-row" style={{ width: "60%" }} />
        <div className="cards">
          {Array.from({ length: 8 }).map((_, i) => (
            <div key={i} className="card skeleton-card">
              <div className="skeleton-row" style={{ width: "55%" }} />
              <div className="skeleton-row" style={{ width: "75%" }} />
              <div className="skeleton-row" style={{ width: "40%" }} />
            </div>
          ))}
        </div>
      </div>
    );
  }
  if (state === "error") return <div className="panel"><p className="error">Could not load the vault.</p></div>;

  return (
    <div className="panel">
      <h1 className="page-title">Vault — Goat Management &amp; History</h1>
      <div className="toolbar">
        <input placeholder="Search goat ID or RFID tag…" value={q} onChange={(e) => setQ(e.target.value)} style={{ minWidth: 220 }} />
        <select value={health} onChange={(e) => setHealth(e.target.value)}>
          <option value="">All health</option>
          <option value="healthy">Healthy</option><option value="sick">Sick</option>
          <option value="critical">Critical</option><option value="unknown">Unknown</option>
        </select>
        <select value={presence} onChange={(e) => setPresence(e.target.value)}>
          <option value="">All presence</option>
          <option value="present">Present</option><option value="overdue">Overdue</option><option value="missing">Missing</option>
        </select>
        <select value={condition} onChange={(e) => setCondition(e.target.value)}>
          <option value="">All conditions</option>
          <option value="none">None</option><option value="anemia">Anemia</option>
          <option value="orf">Orf</option><option value="pneumonia_risk">Pneumonia risk</option><option value="unknown">Unknown</option>
        </select>
        <select value={sort} onChange={(e) => setSort(e.target.value)}>
          <option value="severity">Sort: severity</option>
          <option value="last_scan">Sort: last scan</option>
        </select>
        <button className="act" onClick={exportCsv}>Export CSV</button>
        <span className="count-chip" aria-live="polite">{filtered.length} of {goats.length} goats</span>
      </div>

      {filtered.length === 0 && <p className="empty">No goats match the current filters.</p>}
      <div className="cards">
        {filtered.map((g, i) => (
          <RevealOnce key={g.goat_id} delay={Math.min(i * 0.035, 0.35)}>
          <div className="card" onClick={() => setSelected(g.goat_id)}>
            <h3>{g.goat_id} — {g.name}</h3>
            <div className="sub">{g.tag_id} · {g.breed}</div>
            <div style={{ marginTop: 8, display: "flex", gap: 6, flexWrap: "wrap" }}>
              <Badge tone={statusColor(g)}>{g.presence_status}</Badge>
              <Badge tone={statusColor(g)}>{g.health_status}</Badge>
              {g.suspected_condition !== "none" && <Badge tone="amber">{g.suspected_condition.replace("_", " ")}</Badge>}
            </div>
            <div className="sub" style={{ marginTop: 8 }}>Last Scan: {timeSince(g.last_scan_time)}</div>
          </div>
          </RevealOnce>
        ))}
      </div>

      {selected && <GoatProfileDrawer goatId={selected} onClose={() => setSelected(null)} onEdited={() => setRefreshLocal((k) => k + 1)} />}
    </div>
  );
}

function GoatProfile({ goatId, onClose }: { goatId: string; onClose: () => void }) {
  const [hist, setHist] = useState<History | null>(null);

  useEffect(() => {
    apiGet<History>(`/goats/${goatId}/history?limit=50`).then(setHist).catch(() => setHist(null));
  }, [goatId]);

  return (
    <div className="drawer" style={{ width: 460 }}>
      <button className="close" onClick={onClose} aria-label="Close">×</button>
      {!hist && <p className="loading">Loading history…</p>}
      {hist && (
        <>
          <h2>{hist.goat.goat_id} — {hist.goat.name}</h2>
          <div style={{ display: "flex", gap: 6 }}>
            <Badge tone={statusColor(hist.goat)}>{hist.goat.presence_status}</Badge>
            <Badge tone={statusColor(hist.goat)}>{hist.goat.health_status}</Badge>
          </div>

          <div className="section-title">Temperature trend</div>
          <TempTrend scans={hist.scans} />

          <div className="section-title">Scan timeline</div>
          {hist.scans.slice(0, 10).map((s) => (
            <div key={s.scan_id} className="alert-row">
              <strong>{new Date(s.time_scan).toLocaleString()}</strong>
              <div className="meta">{s.scan_id} · {s.scan_status} · {s.temperature_c != null ? `${s.temperature_c.toFixed(1)}°C` : "no IR"} · FAMACHA {s.famacha_score ?? "–"}</div>
              <div className="meta">Health: {s.health_status}{s.suspected_condition !== "none" ? `, suspected ${s.suspected_condition.replace("_", " ")}` : ""}</div>
              {s.confidence_scores && (
                <div className="meta">
                  {Object.entries(s.confidence_scores).map(([k, v]) => `${k.replace("_", " ")}: ${Math.round(v * 100)}%`).join(" · ")}
                </div>
              )}
              {s.requires_review && <Badge tone="amber">requires review</Badge>}
            </div>
          ))}

          <div className="section-title">Proof-of-Life records</div>
          <p className="note">Append-only, tamper-evident audit records (not blockchain).</p>
          {hist.proof_of_life.slice(0, 8).map((p) => (
            <div key={p.record_id} className="alert-row">
              <div className="meta">{p.record_id} · {p.scan_id} · {new Date(p.timestamp).toLocaleString()} · {p.reader_id}</div>
              <div className="meta" style={{ wordBreak: "break-all" }}>hash: {p.record_hash.slice(0, 24)}…</div>
            </div>
          ))}

          <div className="section-title">Alerts &amp; actions</div>
          {hist.alerts.map((a) => (
            <div key={a.alert_id} className="alert-row">
              <Badge tone={a.resolved ? "grey" : a.severity === "critical" ? "red" : "amber"}>{a.alert_type.toUpperCase()}</Badge>
              <div className="meta">{a.message}</div>
              <div className="meta">{a.acknowledged ? "acknowledged" : "unacknowledged"} · {a.resolved ? "resolved" : "open"}</div>
            </div>
          ))}
          {hist.actions.map((a) => (
            <div key={a.action_id} className="action-row">
              <div className="meta">[{a.status}] {a.action} — {a.assigned_to}</div>
            </div>
          ))}
          <p className="note">No image history is stored or displayed.</p>
        </>
      )}
    </div>
  );
}

function TempTrend({ scans }: { scans: ScanEvent[] }) {
  const points = scans.filter((s) => s.temperature_c != null).slice(0, 20).reverse();
  if (points.length < 2) return <p className="sub">Not enough temperature data.</p>;
  const temps = points.map((p) => p.temperature_c!);
  const min = Math.min(...temps) - 0.2, max = Math.max(...temps) + 0.2;
  const w = 380, h = 90;
  const path = temps.map((t, i) => {
    const x = (i / (temps.length - 1)) * (w - 20) + 10;
    const y = h - 10 - ((t - min) / (max - min)) * (h - 20);
    return `${i === 0 ? "M" : "L"}${x.toFixed(1)},${y.toFixed(1)}`;
  }).join(" ");
  return (
    <svg width={w} height={h} style={{ background: "var(--panel-2)", borderRadius: 8 }}>
      <path d={path} fill="none" stroke="#4f8ef7" strokeWidth={2} />
      {temps.map((t, i) => {
        const x = (i / (temps.length - 1)) * (w - 20) + 10;
        const y = h - 10 - ((t - min) / (max - min)) * (h - 20);
        return <circle key={i} cx={x} cy={y} r={2.5} fill="#e8edf4" />;
      })}
    </svg>
  );
}
