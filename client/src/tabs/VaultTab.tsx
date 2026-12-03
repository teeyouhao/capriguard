import { useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { apiGet, apiPost, apiDelete, type Alert, type ActionItem, type Goat, type ProofOfLifeRecord, type ScanEvent } from "../api";
import { useAuth } from "../auth/AuthContext";
import { statusColor, Badge, timeSince } from "../components/ui";
import { GoatProfile as GoatProfileDrawer } from "../components/GoatProfileDrawer";
import { GoatBreedBadge } from "../components/GoatBreedBadge";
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
  const { user, canEditGoat } = useAuth();
  const [regOpen, setRegOpen] = useState(false);
  const [reg, setReg] = useState({ name: "", breed: "", sex: "Female", age_months: 12, tag_id: "" });
  const [regBusy, setRegBusy] = useState(false);
  const [toast, setToast] = useState<{ msg: string; fail?: boolean } | null>(null);

  useEffect(() => {
    apiGet<{ goats: Goat[] }>("/goats")
      .then((d) => { setGoats(d.goats); setState("ready"); })
      .catch(() => setState("error"));
  }, [refreshKey]);

  async function registerGoat() {
    if (!reg.name || !reg.breed || !reg.tag_id) {
      setToast({ msg: "Name, breed and RFID tag are required", fail: true });
      return;
    }
    setRegBusy(true);
    try {
      await apiPost("/goats", reg);
      setToast({ msg: `Goat registered` });
      setRegOpen(false);
      setReg({ name: "", breed: "", sex: "Female", age_months: 12, tag_id: "" });
      setRefreshLocal((k) => k + 1);
    } catch (err) {
      const msg = err instanceof Error && err.message.includes("409") ? "RFID tag already assigned" : "Registration failed";
      setToast({ msg, fail: true });
    }
    setRegBusy(false);
  }

  async function removeGoat(goatId: string) {
    const reason = window.prompt(`Reason for removing ${goatId} (required). Prefer lifecycle=sold/transferred for normal sales:`);
    if (!reason || reason.trim().length < 3) return;
    if (!window.confirm(`Permanently remove ${goatId} from the herd list? History is retained.`)) return;
    try {
      await apiDelete(`/goats/${goatId}`, { reason: reason.trim() });
      setToast({ msg: `${goatId} removed` });
      setSelected(null);
      setRefreshLocal((k) => k + 1);
    } catch {
      setToast({ msg: "Removal failed", fail: true });
    }
  }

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
        {canEditGoat && <button className="act primary" onClick={() => setRegOpen(true)}>+ Register goat</button>}
        <span className="count-chip" aria-live="polite">{filtered.length} of {goats.length} goats</span>
      </div>

      {filtered.length === 0 && <p className="empty">No goats match the current filters.</p>}
      <div className="cards">
        {filtered.map((g, i) => (
          <RevealOnce key={g.goat_id} delay={Math.min(i * 0.035, 0.35)}>
          <div className="card" onClick={() => setSelected(g.goat_id)}>
            <h3>{g.goat_id} — {g.name}</h3>
            <div className="sub" style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
              <span>{g.tag_id} ·</span>
              <GoatBreedBadge breed={g.breed} size={16} showLabel />
              {g.pregnant && <span className="preg-chip">Pregnant {g.days_pregnant ?? 0}d</span>}
            </div>
            <div style={{ marginTop: 8, display: "flex", gap: 6, flexWrap: "wrap" }}>
              <Badge tone={statusColor(g)}>{g.presence_status}</Badge>
              <Badge tone={statusColor(g)}>{g.health_status}</Badge>
              {g.suspected_condition !== "none" && <Badge tone="amber">{g.suspected_condition.replace("_", " ")}</Badge>}
            </div>
            <div className="sub" style={{ marginTop: 8 }}>Last Scan: {timeSince(g.last_scan_time)}</div>
            {canEditGoat && (
              <div className="row-actions">
                <button className="act danger" onClick={(e) => { e.stopPropagation(); removeGoat(g.goat_id); }}
                  title="Remove from herd (audited; history retained)">Remove</button>
              </div>
            )}
          </div>
          </RevealOnce>
        ))}
      </div>

      {selected && <GoatProfileDrawer goatId={selected} onClose={() => setSelected(null)} onEdited={() => setRefreshLocal((k) => k + 1)} />}

      {/* Register-goat modal (owner only) */}
      <AnimatePresence>
        {regOpen && (
          <motion.div
            className="drawer"
            role="dialog"
            aria-label="Register new goat"
            initial={prefersReducedMotion() ? { opacity: 0 } : { x: 60, opacity: 0 }}
            animate={{ x: 0, opacity: 1 }}
            exit={prefersReducedMotion() ? { opacity: 0 } : { x: 60, opacity: 0 }}
            transition={motionTokens.spring.gentle}
          >
            <button className="close" onClick={() => setRegOpen(false)} aria-label="Close">×</button>
            <h2>Register new goat</h2>
            <p className="note">A goat ID is assigned automatically. New goats start healthy and present; the first RFID scan establishes Last Scan.</p>
            <div className="toolbar" style={{ flexDirection: "column", alignItems: "stretch" }}>
              <label>Name<input value={reg.name} onChange={(e) => setReg({ ...reg, name: e.target.value })} placeholder="e.g. Goat 31" /></label>
              <label>Breed<input value={reg.breed} onChange={(e) => setReg({ ...reg, breed: e.target.value })} placeholder="e.g. Jamnapari" /></label>
              <label>Sex
                <select value={reg.sex} onChange={(e) => setReg({ ...reg, sex: e.target.value })}>
                  <option value="Female">Female</option><option value="Male">Male</option>
                </select>
              </label>
              <label>Age (months)
                <input type="number" min={0} max={600} value={reg.age_months}
                  onChange={(e) => setReg({ ...reg, age_months: Math.max(0, Math.floor(Number(e.target.value) || 0)) })} />
              </label>
              <label>RFID tag (unique)
                <input value={reg.tag_id} onChange={(e) => setReg({ ...reg, tag_id: e.target.value })} placeholder="e.g. RFID-0031" />
              </label>
              <div style={{ display: "flex", gap: 8 }}>
                <button className="act primary" onClick={registerGoat} disabled={regBusy}>Register</button>
                <button className="act" onClick={() => setRegOpen(false)} disabled={regBusy}>Cancel</button>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* toast */}
      <AnimatePresence>
        {toast && (
          <motion.div
            className="toast"
            role="status"
            initial={prefersReducedMotion() ? { opacity: 0 } : { opacity: 0, y: 24, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0 }}
            transition={motionTokens.spring.gentle}
          >
            <span>{toast.msg}</span>
            <button className="act" onClick={() => setToast(null)}>Dismiss</button>
          </motion.div>
        )}
      </AnimatePresence>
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
