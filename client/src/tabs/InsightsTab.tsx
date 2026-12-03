import { useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { apiGet, apiPost, apiPatch, type ActionItem, type Alert, type FarmSummary } from "../api";
import { useAuth } from "../auth/AuthContext";
import { RevealOnce } from "../motion/components";
import { HerdVisualsAndProof } from "../components/HerdVisualsAndProof";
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
  const icon = resolved ? "check_circle" : s === "critical" ? "emergency" : s === "warning" ? "warning" : "info";
  const label = resolved ? "Done" : s === "critical" ? "Urgent" : s === "warning" ? "Check" : "Info";
  return (
    <span className={`sev-pill ${s} ${resolved ? "resolved" : ""}`} aria-label={`severity ${s}`}>
      <span className="material-symbols-rounded" aria-hidden="true">{icon}</span>
      <span>{label}</span>
    </span>
  );
}

const ALERT_LABEL: Record<string, string> = {
  mia: "Missing (MIA)", overdue: "Overdue Scan", anemia_risk: "Anemia Risk", orf_risk: "Orf Risk",
  pneumonia_risk: "Pneumonia Risk", low_confidence: "Low Confidence", camera_failure: "Camera Issue",
  scan_failure: "Scan Issue", reader_offline: "Scanner Offline", invalid_temperature: "Invalid Temp",
  abnormal_temperature: "High / Abnormal Temp", incomplete_scan: "Incomplete Scan",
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
  // collapsible sidebar (non-overlapping flex rail)
  const [sidebarOpen, setSidebarOpen] = useState(true);

  // speech synthesis state for low-literacy / elderly farmer accessibility
  const [speakingId, setSpeakingId] = useState<string | null>(null);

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

  useEffect(() => {
    return () => {
      if (typeof window !== "undefined" && "speechSynthesis" in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, []);

  function toggleSpeak(id: string, text: string) {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) {
      showToast("Voice read-aloud is not supported on this browser.");
      return;
    }
    if (speakingId === id) {
      window.speechSynthesis.cancel();
      setSpeakingId(null);
      return;
    }
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(text);
    utter.rate = 0.92;
    utter.onend = () => setSpeakingId(null);
    utter.onerror = () => setSpeakingId(null);
    setSpeakingId(id);
    window.speechSynthesis.speak(utter);
  }

  function showToast(msg: string, undo?: () => void) {
    setToast({ msg, undo });
    setTimeout(() => setToast(null), 5000);
  }

  async function ackAlert(a: Alert) {
    try { await apiPost(`/alerts/${a.alert_id}/acknowledge`); onDone(); showToast(`Marked seen: ${a.alert_id}`); }
    catch { setError("Failed to acknowledge alert."); }
  }
  async function resolveAlert(a: Alert) {
    try {
      await apiPost(`/alerts/${a.alert_id}/resolve`);
      onDone();
      showToast(`Resolved ${a.alert_id}`, () => {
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

  const alarmScrollRef = useRef<HTMLDivElement>(null);
  const actionScrollRef = useRef<HTMLDivElement>(null);
  const reduced = prefersReducedMotion();

  const openAlerts = alerts.filter((a) => !a.resolved);
  const openAlertCount = openAlerts.length;
  const criticalCount = openAlerts.filter((a) => a.severity === "critical").length;
  const warningCount = openAlerts.filter((a) => a.severity === "warning").length;
  const pendingActionCount = actions.filter((a) => a.status !== "completed").length;

  function clearFilters() { setSeverity(""); setType(""); setGoat(""); setStatus("open"); setSort("critical"); }

  if (state === "loading") return <div className="panel"><p className="loading">Loading insights…</p></div>;
  if (state === "error") return <div className="panel"><p className="error">Could not load insights.</p></div>;

  const reader = summary?.rfid_reader_status ?? "online";
  const { user, logout } = useAuth();

  return (
    <div className="panel insights-panel">
      {/* Top Header: Title + Account Sign Out */}
      <header className="insights-header">
        <div className="insights-title-block">
          <h1>Farm Insights & Alerts</h1>
          <div className="summary-line" aria-live="polite">
            <span>{openAlertCount} open alerts</span>
            <span aria-hidden="true">·</span>
            <span>{pendingActionCount} tasks to do</span>
          </div>
        </div>
        <div className="insights-header-actions">
          <span className="reader-pill" role="status">
            <span className={`reader-dot ${reader}`} aria-hidden="true" />
            <span className="material-symbols-rounded" aria-hidden="true">sensors</span>
            Scanner {reader.charAt(0).toUpperCase() + reader.slice(1)}
          </span>
          <button
            className="act logout-header-btn"
            onClick={() => logout()}
            aria-label="Sign out"
            title={`Sign out (${user?.username ?? ""})`}
          >
            <span className="material-symbols-rounded" aria-hidden="true">logout</span>
            <span>Sign out</span>
          </button>
        </div>
      </header>

      {/* Senior & Low-Literacy Friendly Visual KPI Strip (one-tap filter) */}
      <div className="insights-kpi-strip" role="group" aria-label="Quick status overview">
        <button
          type="button"
          className={`kpi-tile critical ${severity === "critical" ? "active" : ""}`}
          onClick={() => { setSeverity(severity === "critical" ? "" : "critical"); setMobileView("alarms"); }}
        >
          <span className="kpi-icon-wrap critical" aria-hidden="true">
            <span className="material-symbols-rounded">emergency</span>
          </span>
          <span className="kpi-tile-text">
            <strong className="kpi-num">{criticalCount}</strong>
            <span className="kpi-lbl">Urgent</span>
          </span>
        </button>

        <button
          type="button"
          className={`kpi-tile warning ${severity === "warning" ? "active" : ""}`}
          onClick={() => { setSeverity(severity === "warning" ? "" : "warning"); setMobileView("alarms"); }}
        >
          <span className="kpi-icon-wrap warning" aria-hidden="true">
            <span className="material-symbols-rounded">warning</span>
          </span>
          <span className="kpi-tile-text">
            <strong className="kpi-num">{warningCount}</strong>
            <span className="kpi-lbl">Needs Check</span>
          </span>
        </button>

        <button
          type="button"
          className={`kpi-tile brand ${mobileView === "actions" ? "active" : ""}`}
          onClick={() => setMobileView("actions")}
        >
          <span className="kpi-icon-wrap brand" aria-hidden="true">
            <span className="material-symbols-rounded">task_alt</span>
          </span>
          <span className="kpi-tile-text">
            <strong className="kpi-num">{pendingActionCount}</strong>
            <span className="kpi-lbl">To Do</span>
          </span>
        </button>

        <button
          type="button"
          className="kpi-tile neutral"
          onClick={clearFilters}
          title="Show all open alerts and tasks"
        >
          <span className="kpi-icon-wrap neutral" aria-hidden="true">
            <span className="material-symbols-rounded">restart_alt</span>
          </span>
          <span className="kpi-tile-text">
            <strong className="kpi-num">{openAlertCount}</strong>
            <span className="kpi-lbl">Show All Open</span>
          </span>
        </button>
      </div>

      <HerdVisualsAndProof summary={summary} refreshKey={refreshKey} />

      {/* Mobile segmented control */}
      <div className="segmented" role="tablist" aria-label="Insights sections">
        <button role="tab" aria-selected={mobileView === "alarms"} className={mobileView === "alarms" ? "active" : ""}
          onClick={() => setMobileView("alarms")}>
          <span className="material-symbols-rounded" aria-hidden="true">notifications</span>
          Alarms {openAlertCount > 0 && <span className="nav-badge">{openAlertCount}</span>}
        </button>
        <button role="tab" aria-selected={mobileView === "actions"} className={mobileView === "actions" ? "active" : ""}
          onClick={() => setMobileView("actions")}>
          <span className="material-symbols-rounded" aria-hidden="true">checklist</span>
          To Do {pendingActionCount > 0 && <span className="nav-badge">{pendingActionCount}</span>}
        </button>
      </div>

      {error && <p className="error">{error}</p>}

      {/* Non-overlapping Flex Workspace: Collapsible Sidebar + 2-Column Grid */}
      <div className="insights-workspace">
        <aside className={`insights-sidebar ${sidebarOpen ? "open" : "collapsed"}`} aria-label="Insights navigation">
          <button
            className="sidebar-rail"
            onClick={() => setSidebarOpen((o) => !o)}
            aria-expanded={sidebarOpen}
            aria-label={sidebarOpen ? "Collapse sidebar" : "Expand sidebar"}
            title={sidebarOpen ? "Collapse sidebar" : "Expand sidebar"}
          >
            <span className="material-symbols-rounded" aria-hidden="true">
              {sidebarOpen ? "chevron_left" : "chevron_right"}
            </span>
          </button>

          {sidebarOpen && (
            <div className="sidebar-body">
              <div className="sidebar-head">
                <h2>Quick View</h2>
              </div>

              <nav className="sidebar-nav" aria-label="Insights sections">
                <button
                  className={mobileView === "alarms" ? "active" : ""}
                  onClick={() => setMobileView("alarms")}
                  aria-current={mobileView === "alarms" ? "true" : undefined}
                >
                  <span className="material-symbols-rounded" aria-hidden="true">notifications_active</span>
                  <span>Alarms</span>
                  {openAlertCount > 0 && <span className="nav-badge">{openAlertCount}</span>}
                </button>
                <button
                  className={mobileView === "actions" ? "active" : ""}
                  onClick={() => setMobileView("actions")}
                  aria-current={mobileView === "actions" ? "true" : undefined}
                >
                  <span className="material-symbols-rounded" aria-hidden="true">checklist</span>
                  <span>To Do Tasks</span>
                  {pendingActionCount > 0 && <span className="nav-badge">{pendingActionCount}</span>}
                </button>
              </nav>

              <div className="sidebar-section-label">Filter by Priority</div>
              <div className="sidebar-stats">
                {(["critical", "warning", "info"] as const).map((sev) => {
                  const n = alerts.filter((a) => !a.resolved && a.severity === sev).length;
                  const label = sev === "critical" ? "Urgent" : sev === "warning" ? "Check" : "Info";
                  return (
                    <button
                      key={sev}
                      className={`stat-chip ${sev} ${severity === sev ? "selected" : ""}`}
                      onClick={() => { setSeverity(severity === sev ? "" : sev); setMobileView("alarms"); }}
                      title={`${n} open ${label} alerts`}
                    >
                      <span className={`severity-dot ${sev}`} aria-hidden="true" />
                      <span className="stat-num">{n}</span>
                      <span className="stat-label">{label}</span>
                    </button>
                  );
                })}
              </div>

              <div className="sidebar-tip">
                <span className="material-symbols-rounded" aria-hidden="true">volume_up</span>
                <span>Tap <strong>Listen</strong> on any card to hear it read aloud.</span>
              </div>
            </div>
          )}
        </aside>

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
              <div className="col-head-title">
                <span className="material-symbols-rounded" aria-hidden="true">notifications_active</span>
                <h2>Alarms</h2>
              </div>
              <span className="count-chip">{filteredAlerts.length} shown</span>
            </div>

            <div className="insights-filters">
              <select value={severity} onChange={(e) => setSeverity(e.target.value)} aria-label="Severity filter">
                <option value="">All priority</option>
                <option value="critical">Urgent only</option>
                <option value="warning">Needs check</option>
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
                <option value="unack">Unseen</option>
                <option value="">All</option>
              </select>
              <select value={sort} onChange={(e) => setSort(e.target.value)} aria-label="Sort">
                <option value="critical">Urgent first</option>
                <option value="newest">Newest first</option>
              </select>
              <button className="act" onClick={clearFilters}>
                <span className="material-symbols-rounded" aria-hidden="true">filter_alt_off</span>
                <span>Reset</span>
              </button>
            </div>

            <div className="insights-scroll" ref={alarmScrollRef}>
              {filteredAlerts.length === 0 && (
                <div className="empty-state">
                  <span className="material-symbols-rounded" aria-hidden="true">check_circle</span>
                  <p>No alarms match the selected filters.</p>
                </div>
              )}
              {filteredAlerts.map((a, ai) => {
                const spoken = `${ALERT_LABEL[a.alert_type] ?? a.alert_type}${a.goat_id ? ` for goat ${a.goat_id}` : ""}. ${a.message}. Recommended action: ${a.recommended_action}`;
                const isSpeaking = speakingId === `alert-${a.alert_id}`;
                return (
                  <RevealOnce key={a.alert_id} rootRef={alarmScrollRef} delay={Math.min(ai * 0.03, 0.3)}>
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
                        <span className="row-title">
                          {ALERT_LABEL[a.alert_type] ?? a.alert_type}
                          {a.goat_id ? ` · ${a.goat_id}` : ""}
                        </span>
                        <span className="row-time">{timeAgo(a.created_at)}</span>
                      </div>
                      <div className="row-desc">{a.message}</div>
                      <div className="row-advice">
                        <span className="material-symbols-rounded" aria-hidden="true">arrow_forward</span>
                        <span>{a.recommended_action}</span>
                      </div>
                      <div className="row-actions">
                        <button
                          type="button"
                          className={`act listen-btn ${isSpeaking ? "active" : ""}`}
                          onClick={(e) => { e.stopPropagation(); toggleSpeak(`alert-${a.alert_id}`, spoken); }}
                          aria-label={isSpeaking ? "Stop reading" : "Listen to alarm"}
                        >
                          <span className="material-symbols-rounded" aria-hidden="true">{isSpeaking ? "stop_circle" : "volume_up"}</span>
                          <span>{isSpeaking ? "Stop" : "Listen"}</span>
                        </button>
                        <button
                          type="button"
                          className="act"
                          disabled={a.acknowledged}
                          onClick={(e) => { e.stopPropagation(); ackAlert(a); }}
                        >
                          <span className="material-symbols-rounded" aria-hidden="true">visibility</span>
                          <span>{a.acknowledged ? "Seen" : "Mark Seen"}</span>
                        </button>
                        <button
                          type="button"
                          className="act primary"
                          disabled={a.resolved}
                          onClick={(e) => { e.stopPropagation(); resolveAlert(a); }}
                        >
                          <span className="material-symbols-rounded" aria-hidden="true">check_circle</span>
                          <span>{a.resolved ? "Done" : "Resolve"}</span>
                        </button>
                      </div>
                    </div>
                  </RevealOnce>
                );
              })}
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
              <div className="col-head-title">
                <span className="material-symbols-rounded" aria-hidden="true">checklist</span>
                <h2>To Do Tasks</h2>
              </div>
              <span className="count-chip">{filteredActions.filter((a) => a.status !== "completed").length} pending</span>
            </div>
            <div className="insights-scroll" ref={actionScrollRef}>
              {filteredActions.length === 0 && (
                <div className="empty-state">
                  <span className="material-symbols-rounded" aria-hidden="true">task_alt</span>
                  <p>All caught up. No pending tasks.</p>
                </div>
              )}
              {filteredActions.map((a, ai) => {
                const spoken = `Task: ${a.action}${a.goat_id ? ` for goat ${a.goat_id}` : ""}. Priority: ${a.priority}. Assigned to ${a.assigned_to}.`;
                const isSpeaking = speakingId === `action-${a.action_id}`;
                return (
                  <RevealOnce key={a.action_id} rootRef={actionScrollRef} delay={Math.min(ai * 0.03, 0.3)}>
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
                        <span className="chip">{a.assigned_to}</span>
                        <span className="chip">{a.status}</span>
                      </div>
                      <div className="row-actions">
                        <button
                          type="button"
                          className={`act listen-btn ${isSpeaking ? "active" : ""}`}
                          onClick={(e) => { e.stopPropagation(); toggleSpeak(`action-${a.action_id}`, spoken); }}
                          aria-label={isSpeaking ? "Stop reading" : "Listen to task"}
                        >
                          <span className="material-symbols-rounded" aria-hidden="true">{isSpeaking ? "stop_circle" : "volume_up"}</span>
                          <span>{isSpeaking ? "Stop" : "Listen"}</span>
                        </button>
                        {a.status !== "completed" && (
                          <button
                            type="button"
                            className="act primary"
                            onClick={(e) => { e.stopPropagation(); completeAction(a); }}
                          >
                            <span className="material-symbols-rounded" aria-hidden="true">done_all</span>
                            <span>Mark Done</span>
                          </button>
                        )}
                        <button
                          type="button"
                          className="act"
                          onClick={(e) => { e.stopPropagation(); setOpenAction(a); setDrawerNotes(a.notes); setDrawerAssignee(a.assigned_to); }}
                        >
                          <span className="material-symbols-rounded" aria-hidden="true">info</span>
                          <span>Details</span>
                        </button>
                      </div>
                    </div>
                  </RevealOnce>
                );
              })}
            </div>
          </motion.section>
        </div>
      </div>

      {/* Alarm details drawer */}
      <AnimatePresence>
        {openAlert && (
          <DetailsDrawer open onClose={() => setOpenAlert(null)} title={ALERT_LABEL[openAlert.alert_type] ?? openAlert.alert_type}>
            <div className="row-meta" style={{ marginBottom: 12 }}>
              <SeverityChip severity={openAlert.severity} resolved={openAlert.resolved} />
              {openAlert.goat_id && <span className="chip">{openAlert.goat_id}</span>}
              <button
                type="button"
                className={`act listen-btn ${speakingId === `drawer-alert-${openAlert.alert_id}` ? "active" : ""}`}
                onClick={() => toggleSpeak(
                  `drawer-alert-${openAlert.alert_id}`,
                  `${ALERT_LABEL[openAlert.alert_type] ?? openAlert.alert_type}. ${openAlert.message}. Recommended action: ${openAlert.recommended_action}`
                )}
              >
                <span className="material-symbols-rounded" aria-hidden="true">
                  {speakingId === `drawer-alert-${openAlert.alert_id}` ? "stop_circle" : "volume_up"}
                </span>
                <span>{speakingId === `drawer-alert-${openAlert.alert_id}` ? "Stop" : "Listen"}</span>
              </button>
            </div>
            <p style={{ fontSize: 16, lineHeight: 1.55, margin: "8px 0 12px" }}>{openAlert.message}</p>
            {openAlert.reason && <p className="note">Reason: {openAlert.reason}</p>}
            <p className="note">Recommended action: {openAlert.recommended_action}</p>
            <dl className="kv">
              <dt>Alert ID</dt><dd>{openAlert.alert_id}</dd>
              <dt>Created</dt><dd>{new Date(openAlert.created_at).toLocaleString()}</dd>
              <dt>Status</dt><dd>{openAlert.resolved ? "resolved" : openAlert.acknowledged ? "seen" : "open"}</dd>
            </dl>
            <div className="toolbar" style={{ marginTop: 14 }}>
              <button className="act" disabled={openAlert.acknowledged} onClick={() => ackAlert(openAlert)}>
                <span className="material-symbols-rounded" aria-hidden="true">visibility</span>
                <span>Mark Seen</span>
              </button>
              <button className="act primary" disabled={openAlert.resolved} onClick={() => resolveAlert(openAlert)}>
                <span className="material-symbols-rounded" aria-hidden="true">check_circle</span>
                <span>Resolve</span>
              </button>
            </div>
          </DetailsDrawer>
        )}
      </AnimatePresence>

      {/* Action details drawer */}
      <AnimatePresence>
        {openAction && (
          <DetailsDrawer open onClose={() => setOpenAction(null)} title="Task Details">
            <p style={{ fontSize: 16, lineHeight: 1.55, fontWeight: 600 }}>{openAction.action}</p>
            <dl className="kv">
              <dt>Action ID</dt><dd>{openAction.action_id}</dd>
              <dt>Priority</dt><dd style={{ textTransform: "capitalize" }}>{openAction.priority}</dd>
              <dt>Goat</dt><dd>{openAction.goat_id ?? "—"}</dd>
              <dt>Related alert</dt><dd>{openAction.alert_id ?? "—"}</dd>
              <dt>Created</dt><dd>{new Date(openAction.created_at).toLocaleString()}</dd>
              <dt>Status</dt><dd>{openAction.status}</dd>
            </dl>
            <div className="toolbar" style={{ flexDirection: "column", alignItems: "stretch", gap: 10 }}>
              <label style={{ fontSize: 14, fontWeight: 600, color: "var(--text-primary)" }}>Assignee
                <input value={drawerAssignee} onChange={(e) => setDrawerAssignee(e.target.value)} style={{ width: "100%", marginTop: 6 }} />
              </label>
              <label style={{ fontSize: 14, fontWeight: 600, color: "var(--text-primary)" }}>Notes
                <textarea value={drawerNotes} onChange={(e) => setDrawerNotes(e.target.value)}
                  style={{ width: "100%", marginTop: 6, minHeight: 80, background: "#ffffff", color: "var(--text-primary)", border: "1px solid var(--border-soft)", borderRadius: 10, padding: 10, fontSize: 14 }} />
              </label>
              <div style={{ display: "flex", gap: 10, marginTop: 4 }}>
                <button className="act" onClick={() => saveActionDetail(openAction)}>Save Notes</button>
                {openAction.status !== "completed" && (
                  <button className="act primary" onClick={() => { completeAction(openAction); setOpenAction(null); }}>
                    <span className="material-symbols-rounded" aria-hidden="true">done_all</span>
                    <span>Mark Done</span>
                  </button>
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
