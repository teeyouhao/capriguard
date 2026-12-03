import { useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { apiGet, apiPost, apiPatch, type ActionItem, type Alert, type FarmSummary } from "../api";
import { useAuth } from "../auth/AuthContext";
import { RevealOnce } from "../motion/components";
import { motionTokens, prefersReducedMotion } from "../motion/tokens";

/* ---------- shared bits ---------- */

function timeAgo(iso: string): string {
  const diff = Date.now() - new Date(iso).getTime();
  const m = Math.floor(diff / 60000);
  if (m < 1) return "now";
  if (m < 60) return `${m}m ago`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h ago`;
  return `${Math.floor(h / 24)}d ago`;
}

function SeverityChip({ severity, resolved }: { severity: string; resolved?: boolean }) {
  const s = resolved ? "info" : severity === "critical" ? "critical" : severity === "warning" ? "warning" : "info";
  return (
    <span className="row-meta" style={{ gap: 6 }}>
      <span className={`severity-dot ${s}`} aria-hidden="true" />
      <span className="chip" aria-label={`severity ${s}`}>{resolved ? "resolved" : s}</span>
    </span>
  );
}

const ALERT_LABEL: Record<string, string> = {
  mia: "MIA", overdue: "Overdue", anemia_risk: "Anemia risk", orf_risk: "Orf risk",
  pneumonia_risk: "Pneumonia risk", low_confidence: "Low confidence", camera_failure: "Camera failure",
  scan_failure: "Scan failure", reader_offline: "Reader offline", invalid_temperature: "Invalid temperature",
  abnormal_temperature: "Abnormal temperature", incomplete_scan: "Incomplete scan",
};

const PRIORITY_TONE: Record<string, "red" | "amber" | "grey"> = { high: "red", medium: "amber", low: "grey" };

/* ---------- details drawer ---------- */

function DetailsDrawer({ open, onClose, children, title }: {
  open: boolean; onClose: () => void; children: React.ReactNode; title: string;
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  const reduced = prefersReducedMotion();
  if (!open) return null;
  return (
    <motion.div
      className="drawer"
      role="dialog"
      aria-modal="false"
      aria-label={title}
      initial={reduced ? { opacity: 0 } : { x: 60, opacity: 0 }}
      animate={{ x: 0, opacity: 1 }}
      exit={reduced ? { opacity: 0 } : { x: 60, opacity: 0 }}
      transition={motionTokens.spring.gentle}
    >
      <button className="close" onClick={onClose} aria-label="Close details">×</button>
      <h2>{title}</h2>
      {children}
    </motion.div>
  );
}

/* ---------- main ---------- */

export default function InsightsTab({ summary, refreshKey, onDone }: {
  summary: FarmSummary | null;
  refreshKey: number;
  onDone: () => void;
}) {
  const [alerts, setAlerts] = useState<Alert[]>([]);
  const [actions, setActions] = useState<ActionItem[]>([]);
  const [state, setState] = useState<"loading" | "ready" | "error">("loading");
  const [error, setError] = useState("");
  const [toast, setToast] = useState<{ msg: string; undo?: () => void } | null>(null);

  // filters
  const [severity, setSeverity] = useState("");
  const [type, setType] = useState("");
  const [goat, setGoat] = useState("");
  const [status, setStatus] = useState("open");
  const [sort, setSort] = useState("critical");
  const [mobileView, setMobileView] = useState<"alarms" | "actions">("alarms");
  // collapsible sidebar
  const [sidebarOpen, setSidebarOpen] = useState(true);

  // drawer: which alarm/action is open
  const [openAlert, setOpenAlert] = useState<Alert | null>(null);
  const [openAction, setOpenAction] = useState<ActionItem | null>(null);
  const [drawerNotes, setDrawerNotes] = useState("");
  const [drawerAssignee, setDrawerAssignee] = useState("");

  useEffect(() => {
    Promise.all([apiGet<{ alerts: Alert[] }>("/alerts"), apiGet<{ actions: ActionItem[] }>("/actions")])
      .then(([a, act]) => { setAlerts(a.alerts); setActions(act.actions); setState("ready"); })
      .catch(() => setState("error"));
  }, [refreshKey]);

  function showToast(msg: string, undo?: () => void) {
    setToast({ msg, undo });
    setTimeout(() => setToast(null), 5000);
  }

  async function ackAlert(a: Alert) {
    try { await apiPost(`/alerts/${a.alert_id}/acknowledge`); onDone(); showToast(`Acknowledged ${a.alert_id}`); }
    catch { setError("Failed to acknowledge alert."); }
  }
  async function resolveAlert(a: Alert) {
    try {
      await apiPost(`/alerts/${a.alert_id}/resolve`);
      onDone();
      showToast(`Resolved ${a.alert_id}`, () => {
        // best-effort undo: reopening resolved alerts isn't in the API contract,
        // so undo simply re-acknowledges and reports; kept honest by wording.
        showToast("Undo not available for resolved alerts", undefined);
      });
    } catch { setError("Failed to resolve alert."); }
  }
  async function completeAction(a: ActionItem) {
    try {
      await apiPost(`/actions/${a.action_id}/complete`, { notes: a.notes || undefined });
      onDone();
      showToast(`Completed ${a.action_id}`);
    } catch { setError("Failed to complete action."); }
  }
  async function saveActionDetail(a: ActionItem) {
    try {
      await apiPatch(`/actions/${a.action_id}`, {
        assigned_to: drawerAssignee || a.assigned_to,
        notes: drawerNotes,
      });
      onDone();
      setOpenAction(null);
      showToast(`Updated ${a.action_id}`);
    } catch { setError("Failed to update action."); }
  }

  const goatIds = useMemo(() => [...new Set(alerts.map((a) => a.goat_id).filter(Boolean) as string[])].sort(), [alerts]);

  const filteredAlerts = useMemo(() => {
    let list = alerts;
    if (severity) list = list.filter((a) => a.severity === severity);
    if (type) list = list.filter((a) => a.alert_type === type);
    if (goat) list = list.filter((a) => a.goat_id === goat);
    if (status === "open") list = list.filter((a) => !a.resolved);
    else if (status === "unack") list = list.filter((a) => !a.resolved && !a.acknowledged);
    if (sort === "critical") {
      list = [...list].sort((a, b) =>
        (a.resolved ? 1 : 0) - (b.resolved ? 1 : 0) ||
        (a.severity === "critical" ? 0 : 1) - (b.severity === "critical" ? 0 : 1) ||
        b.created_at.localeCompare(a.created_at));
    } else {
      list = [...list].sort((a, b) => b.created_at.localeCompare(a.created_at));
    }
    return list;
  }, [alerts, severity, type, goat, status, sort]);

  const filteredActions = useMemo(() => {
    let list = actions;
    if (status === "open") list = list.filter((a) => a.status !== "completed");
    if (sort === "critical") {
      const rank = { high: 0, medium: 1, low: 2 } as Record<string, number>;
      list = [...list].sort((a, b) =>
        (a.status === "completed" ? 1 : 0) - (b.status === "completed" ? 1 : 0) ||
        (rank[a.priority] ?? 3) - (rank[b.priority] ?? 3));
    }
    return list;
  }, [actions, status, sort]);

  // Scroll container refs for per-panel reveal roots.
  const alarmScrollRef = useRef<HTMLDivElement>(null);
  const actionScrollRef = useRef<HTMLDivElement>(null);
  const reduced = prefersReducedMotion();

  const openAlertCount = alerts.filter((a) => !a.resolved).length;
  const pendingActionCount = actions.filter((a) => a.status !== "completed").length;

  function clearFilters() { setSeverity(""); setType(""); setGoat(""); setStatus("open"); setSort("critical"); }

  if (state === "loading") return <div className="panel"><p className="loading">Loading insights…</p></div>;
  if (state === "error") return <div className="panel"><p className="error">Could not load insights.</p></div>;

  const reader = summary?.rfid_reader_status ?? "online";
  const { user, logout } = useAuth();

  return (
    <div className="panel insights-panel">
      {/* Sign out lives only on the Insights page, bottom-right */}
      <button
        className="logout-btn act"
        style={{ top: "auto", bottom: 14 }}
        onClick={() => logout()}
        aria-label="Sign out"
        title={`Sign out (${user?.username ?? ""})`}
      >
        Sign out
      </button>

      {/* Sidebar: collapse toggle rail + slide-out panel with sections,
          quick stats and the filter set. Slides with the liquid-glass look. */}
      <div className={`insights-sidebar ${sidebarOpen ? "open" : ""}`}>
        <button
          className="sidebar-rail"
          onClick={() => setSidebarOpen((o) => !o)}
          aria-expanded={sidebarOpen}
          aria-label={sidebarOpen ? "Collapse sidebar" : "Expand sidebar"}
          title={sidebarOpen ? "Collapse" : "Expand"}
        >
          <span className="material-symbols-rounded" aria-hidden="true">
            {sidebarOpen ? "chevron_left" : "chevron_right"}
          </span>
        </button>
        <div className="sidebar-body">
          <div className="sidebar-head">
            <h2>Insights</h2>
            <span className="reader-dot-wrap">
              <span className={`reader-dot ${reader}`} aria-hidden="true" />
              Reader {reader.charAt(0).toUpperCase() + reader.slice(1)}
            </span>
          </div>

          {/* Section jump + counts */}
          <nav className="sidebar-nav" aria-label="Insights sections">
            <button
              className={mobileView === "alarms" ? "active" : ""}
              onClick={() => setMobileView("alarms")}
              aria-current={mobileView === "alarms" ? "true" : undefined}
            >
              <span className="material-symbols-rounded" aria-hidden="true">notifications</span>
              Alarms
              {openAlertCount > 0 && <span className="nav-badge">{openAlertCount}</span>}
            </button>
            <button
              className={mobileView === "actions" ? "active" : ""}
              onClick={() => setMobileView("actions")}
              aria-current={mobileView === "actions" ? "true" : undefined}
            >
              <span className="material-symbols-rounded" aria-hidden="true">checklist</span>
              Actions
              {pendingActionCount > 0 && <span className="nav-badge">{pendingActionCount}</span>}
            </button>
          </nav>

          {/* Quick severity jump (sets the filter + jumps to alarms) */}
          <div className="sidebar-stats">
            {(["critical", "warning", "info"] as const).map((sev) => {
              const n = alerts.filter((a) => !a.resolved && a.severity === sev).length;
              return (
                <button
                  key={sev}
                  className={`stat-chip ${sev} ${severity === sev ? "selected" : ""}`}
                  onClick={() => { setSeverity(severity === sev ? "" : sev); setMobileView("alarms"); }}
                  title={`${n} open ${sev} alerts`}
                >
                  <span className={`severity-dot ${sev === "critical" ? "critical" : sev === "warning" ? "warning" : "info"}`} aria-hidden="true" />
                  {n}
                  <span className="stat-label">{sev}</span>
                </button>
              );
            })}
          </div>

          {/* Filters relocated into the sidebar */}
          <div className="sidebar-filters">
            <label>
              Severity
              <select value={severity} onChange={(e) => setSeverity(e.target.value)} aria-label="Severity filter">
                <option value="">All</option>
                <option value="critical">Critical</option>
                <option value="warning">Warning</option>
                <option value="info">Info</option>
              </select>
            </label>
            <label>
              Status
              <select value={status} onChange={(e) => setStatus(e.target.value)} aria-label="Status filter">
                <option value="open">Open</option>
                <option value="unack">Unacknowledged</option>
                <option value="">All</option>
              </select>
            </label>
            <label>
              Sort
              <select value={sort} onChange={(e) => setSort(e.target.value)} aria-label="Sort">
                <option value="critical">Critical first</option>
                <option value="newest">Newest first</option>
              </select>
            </label>
            <button className="act" onClick={clearFilters}>
              <span className="material-symbols-rounded" aria-hidden="true">filter_alt_off</span>
              Clear filters
            </button>
          </div>
        </div>
      </div>

      {/* Compact header */}
      <div className="insights-header">
        <h1>Insights</h1>
        <div className="summary-line" aria-live="polite">
          <span>{openAlertCount} open alerts</span>
          <span>·</span>
          <span>{pendingActionCount} pending actions</span>
          <span>·</span>
          <span>
            <span className={`reader-dot ${reader}`} aria-hidden="true" />
            Reader {reader.charAt(0).toUpperCase() + reader.slice(1)}
          </span>
        </div>
      </div>

      {/* Mobile segmented control */}
      <div className="segmented" role="tablist" aria-label="Insights sections">
        <button role="tab" aria-selected={mobileView === "alarms"} className={mobileView === "alarms" ? "active" : ""}
          onClick={() => setMobileView("alarms")}>
          Alarms {openAlertCount > 0 && <span className="nav-badge">{openAlertCount}</span>}
        </button>
        <button role="tab" aria-selected={mobileView === "actions"} className={mobileView === "actions" ? "active" : ""}
          onClick={() => setMobileView("actions")}>
          Actions {pendingActionCount > 0 && <span className="nav-badge">{pendingActionCount}</span>}
        </button>
      </div>

      {error && <p className="error">{error}</p>}

      <div className="insights-grid">
        {/* Alarms column */}
        <motion.section
          className={`insights-col ${mobileView === "alarms" ? "" : "mobile-hidden"}`}
          aria-label="Alarms"
          initial={reduced ? undefined : { opacity: 0, x: -18 }}
          animate={{ opacity: 1, x: 0 }}
          transition={{ duration: motionTokens.normal / 1000, ease: motionTokens.easing.standard }}
        >
          <div className="insights-col-head">
            <h2>Alarms</h2>
            <span className="count-chip">{filteredAlerts.length} shown</span>
          </div>
          <div className="insights-filters" style={{ padding: "8px 14px 0" }}>
            <select value={severity} onChange={(e) => setSeverity(e.target.value)} aria-label="Severity filter">
              <option value="">All severity</option>
              <option value="critical">Critical</option>
              <option value="warning">Warning</option>
              <option value="info">Info</option>
            </select>
            <select value={type} onChange={(e) => setType(e.target.value)} aria-label="Alert type filter">
              <option value="">All types</option>
              {[...new Set(alerts.map((a) => a.alert_type))].sort().map((t) => (
                <option key={t} value={t}>{ALERT_LABEL[t] ?? t}</option>
              ))}
            </select>
            <select value={goat} onChange={(e) => setGoat(e.target.value)} aria-label="Goat filter">
              <option value="">All goats</option>
              {goatIds.map((id) => <option key={id} value={id}>{id}</option>)}
            </select>
            <select value={status} onChange={(e) => setStatus(e.target.value)} aria-label="Status filter">
              <option value="open">Open</option>
              <option value="unack">Unacknowledged</option>
              <option value="">All</option>
            </select>
            <select value={sort} onChange={(e) => setSort(e.target.value)} aria-label="Sort">
              <option value="critical">Critical first</option>
              <option value="newest">Newest first</option>
            </select>
            <button className="act" onClick={clearFilters}>Clear</button>
          </div>
          <div className="insights-scroll">
            {filteredAlerts.length === 0 && <p className="empty">No alarms match the filters.</p>}
            {filteredAlerts.map((a, ai) => (
              <RevealOnce key={a.alert_id} rootRef={alarmScrollRef} delay={Math.min(ai * 0.04, 0.35)}>
              <div
                className={`row-card ${!a.resolved && a.severity === "critical" ? "critical" : !a.resolved && a.severity === "warning" ? "warning" : "info"} ${a.resolved ? "resolved" : ""}`}
                onClick={() => setOpenAlert(a)}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => { if (e.key === "Enter") setOpenAlert(a); }}
                aria-label={`${a.alert_type} alarm for ${a.goat_id ?? "system"}`}
              >
                <div className="row-top">
                  <SeverityChip severity={a.severity} resolved={a.resolved} />
                  <span className="row-title">{ALERT_LABEL[a.alert_type] ?? a.alert_type}{a.goat_id ? ` · ${a.goat_id}` : ""}</span>
                  <span className="row-time">{timeAgo(a.created_at)}</span>
                </div>
                <div className="row-desc">{a.message}</div>
                <div className="row-meta">
                  <span className="chip">{a.acknowledged ? "acknowledged" : "unacknowledged"}</span>
                  <span className="chip">{a.recommended_action.slice(0, 46)}{a.recommended_action.length > 46 ? "…" : ""}</span>
                </div>
                <div className="row-actions">
                  <button className="act" disabled={a.acknowledged}
                    onClick={(e) => { e.stopPropagation(); ackAlert(a); }}>Acknowledge</button>
                  <button className="act primary" disabled={a.resolved}
                    onClick={(e) => { e.stopPropagation(); resolveAlert(a); }}>Resolve</button>
                </div>
              </div>
              </RevealOnce>
            ))}
          </div>
        </motion.section>

        {/* Actions column */}
        <motion.section
          className={`insights-col ${mobileView === "actions" ? "" : "mobile-hidden"}`}
          aria-label="Actionable items"
          initial={reduced ? undefined : { opacity: 0, x: 18 }}
          animate={{ opacity: 1, x: 0 }}
          transition={{ duration: motionTokens.normal / 1000, ease: motionTokens.easing.standard, delay: 0.05 }}
        >
          <div className="insights-col-head">
            <h2>Actionable items</h2>
            <span className="count-chip">{filteredActions.filter((a) => a.status !== "completed").length} pending</span>
          </div>
          <div className="insights-scroll">
            {filteredActions.length === 0 && <p className="empty">No actions.</p>}
            {filteredActions.map((a, ai) => (
              <RevealOnce key={a.action_id} rootRef={actionScrollRef} delay={Math.min(ai * 0.04, 0.35)}>
              <div
                className={`row-card ${a.priority === "high" && a.status !== "completed" ? "critical" : a.priority === "medium" ? "warning" : "info"} ${a.status === "completed" ? "resolved" : ""}`}
                onClick={() => { setOpenAction(a); setDrawerNotes(a.notes); setDrawerAssignee(a.assigned_to); }}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => { if (e.key === "Enter") { setOpenAction(a); setDrawerNotes(a.notes); setDrawerAssignee(a.assigned_to); } }}
                aria-label={`Action: ${a.action}`}
              >
                <div className="row-top">
                  <span className={`badge ${PRIORITY_TONE[a.priority] ?? "grey"}`}>{a.priority.toUpperCase()}</span>
                  <span className="row-title">{a.action}</span>
                  <span className="row-time">{timeAgo(a.created_at)}</span>
                </div>
                <div className="row-meta">
                  {a.goat_id && <span className="chip">{a.goat_id}</span>}
                  {a.alert_id && <span className="chip">{a.alert_id}</span>}
                  <span className="chip">{a.assigned_to}</span>
                  <span className="chip">{a.status}</span>
                </div>
                {a.status !== "completed" && (
                  <div className="row-actions">
                    <button className="act primary" onClick={(e) => { e.stopPropagation(); completeAction(a); }}>Complete</button>
                    <button className="act" onClick={(e) => { e.stopPropagation(); setOpenAction(a); setDrawerNotes(a.notes); setDrawerAssignee(a.assigned_to); }}>Details</button>
                  </div>
                )}
              </div>
              </RevealOnce>
            ))}
          </div>
        </motion.section>
      </div>

      {/* Alarm details drawer */}
      <AnimatePresence>
        {openAlert && (
          <DetailsDrawer open onClose={() => setOpenAlert(null)} title={ALERT_LABEL[openAlert.alert_type] ?? openAlert.alert_type}>
          <div className="row-meta" style={{ marginBottom: 10 }}>
            <SeverityChip severity={openAlert.severity} resolved={openAlert.resolved} />
            {openAlert.goat_id && <span className="chip">{openAlert.goat_id}</span>}
          </div>
          <dl className="kv">
            <dt>Alert ID</dt><dd>{openAlert.alert_id}</dd>
            <dt>Created</dt><dd>{new Date(openAlert.created_at).toLocaleString()}</dd>
            <dt>Status</dt><dd>{openAlert.resolved ? "resolved" : openAlert.acknowledged ? "acknowledged" : "open"}</dd>
          </dl>
          <p style={{ fontSize: 14 }}>{openAlert.message}</p>
          {openAlert.reason && <p className="note">Reason: {openAlert.reason}</p>}
          <p className="note">Recommended action: {openAlert.recommended_action}</p>
          <div className="toolbar">
            <button className="act" disabled={openAlert.acknowledged} onClick={() => ackAlert(openAlert)}>Acknowledge</button>
            <button className="act primary" disabled={openAlert.resolved} onClick={() => resolveAlert(openAlert)}>Resolve</button>
          </div>
        </DetailsDrawer>
        )}
      </AnimatePresence>

      {/* Action details drawer */}
      <AnimatePresence>
        {openAction && (
          <DetailsDrawer open onClose={() => setOpenAction(null)} title="Action details">
          <dl className="kv">
            <dt>Action ID</dt><dd>{openAction.action_id}</dd>
            <dt>Priority</dt><dd style={{ textTransform: "capitalize" }}>{openAction.priority}</dd>
            <dt>Goat</dt><dd>{openAction.goat_id ?? "—"}</dd>
            <dt>Related alert</dt><dd>{openAction.alert_id ?? "—"}</dd>
            <dt>Created</dt><dd>{new Date(openAction.created_at).toLocaleString()}</dd>
            <dt>Status</dt><dd>{openAction.status}</dd>
          </dl>
          <p style={{ fontSize: 14 }}>{openAction.action}</p>
          <div className="toolbar" style={{ flexDirection: "column", alignItems: "stretch" }}>
            <label style={{ fontSize: 12, color: "var(--text-secondary)" }}>Assignee
              <input value={drawerAssignee} onChange={(e) => setDrawerAssignee(e.target.value)} style={{ width: "100%", marginTop: 4 }} />
            </label>
            <label style={{ fontSize: 12, color: "var(--text-secondary)" }}>Notes
              <textarea value={drawerNotes} onChange={(e) => setDrawerNotes(e.target.value)}
                style={{ width: "100%", marginTop: 4, minHeight: 70, background: "var(--surface-elevated)", color: "var(--text-primary)", border: "1px solid var(--border)", borderRadius: 8, padding: 8 }} />
            </label>
            <div style={{ display: "flex", gap: 8 }}>
              <button className="act" onClick={() => saveActionDetail(openAction)}>Save</button>
              {openAction.status !== "completed" && (
                <button className="act primary" onClick={() => { completeAction(openAction); setOpenAction(null); }}>Complete</button>
              )}
            </div>
          </div>
        </DetailsDrawer>
        )}
      </AnimatePresence>

      {/* Undo/confirm toast */}
      <AnimatePresence>
        {toast && (
          <motion.div
            className="toast"
            role="status"
            initial={reduced ? { opacity: 0 } : { opacity: 0, y: 24, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={reduced ? { opacity: 0 } : { opacity: 0, y: 12 }}
            transition={motionTokens.spring.gentle}
          >
            <span>{toast.msg}</span>
            {toast.undo && <button className="act" onClick={() => { toast.undo?.(); setToast(null); }}>Undo</button>}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
