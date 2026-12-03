import { useCallback, useEffect, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { apiGet, apiPatch, apiPost, type Alert, type ActionItem, type Goat, type HealthStatusOverride, type ProofOfLifeRecord, type ScanEvent, type AuditEntry, type PresenceVerification } from "../api";
import { statusColor, Badge } from "../components/ui";
import { GoatBreedBadge } from "../components/GoatBreedBadge";
import { useAuth } from "../auth/AuthContext";
import { motionTokens, prefersReducedMotion } from "../motion/tokens";

interface History {
  goat: Goat & { version: number };
  effectiveHealthStatus?: string;
  effectiveSuspectedCondition?: string;
  activeHealthOverride?: HealthStatusOverride | null;
  healthOverrides?: HealthStatusOverride[];
  presenceVerifications?: PresenceVerification[];
  audit?: AuditEntry[];
  scans: ScanEvent[];
  proof_of_life: ProofOfLifeRecord[];
  alerts: Alert[];
  actions: ActionItem[];
}

const LIFECYCLE_LABEL: Record<string, string> = {
  active: "Active", isolated: "Isolated", under_treatment: "Under treatment",
  transferred: "Transferred", sold: "Sold",
};

/** Goat detail drawer: read-only view + explicit edit mode (owner only). */
export function GoatProfile({ goatId, onClose, onEdited }: {
  goatId: string;
  onClose: () => void;
  onEdited?: () => void;
}) {
  const { user, canEditGoat } = useAuth();
  const [hist, setHist] = useState<History | null>(null);
  const [editing, setEditing] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [toast, setToast] = useState<{ msg: string; fail?: boolean } | null>(null);

  // editable fields
  const [name, setName] = useState("");
  const [breed, setBreed] = useState("");
  const [sex, setSex] = useState("");
  const [ageMonths, setAgeMonths] = useState(0);
  const [tagId, setTagId] = useState("");
  const [active, setActive] = useState(true);
  const [lifecycle, setLifecycle] = useState("active");
  const [editReason, setEditReason] = useState("");
  const [version, setVersion] = useState(1);
  const [confirmRfid, setConfirmRfid] = useState(false);

  // health override form
  const [ovStatus, setOvStatus] = useState("sick");
  const [ovCondition, setOvCondition] = useState("anemia");
  const [ovReason, setOvReason] = useState("");

  const reload = useCallback(() => {
    apiGet<History>(`/goats/${goatId}/history?limit=50`).then((h) => {
      setHist(h);
      setVersion(h.goat.version ?? 1);
    }).catch(() => setHist(null));
  }, [goatId]);

  useEffect(() => { reload(); }, [reload, onEdited]);

  function startEditing() {
    if (!hist) return;
    setName(hist.goat.name);
    setBreed(hist.goat.breed);
    setSex(hist.goat.sex);
    setAgeMonths(hist.goat.age_months);
    setTagId(hist.goat.tag_id);
    setActive(hist.goat.active);
    setLifecycle(hist.goat.restriction === "sold" ? "sold" : hist.goat.restriction === "transferred" ? "transferred" : hist.goat.restriction === "isolated" ? "isolated" : hist.goat.restriction === "under_treatment" ? "under_treatment" : "active");
    setEditReason("");
    setConfirmRfid(false);
    setDirty(false);
    setEditing(true);
  }

  const original = hist ? JSON.stringify({ name: hist.goat.name, breed: hist.goat.breed, sex: hist.goat.sex, age: hist.goat.age_months, tag: hist.goat.tag_id, active: hist.goat.active, lifecycle: hist.goat.restriction }) : "";
  const current = JSON.stringify({ name, breed, sex, age: ageMonths, tag: tagId, active, lifecycle });
  const hasChanges = current !== original;

  async function save() {
    if (!hist || !hasChanges) return;
    if (editReason.trim().length < 3) {
      setToast({ msg: "A reason (min 3 chars) is required for audit", fail: true });
      return;
    }
    setSaving(true);
    try {
      const res = await apiPatch<{ error?: string }>(`/goats/${goatId}`, {
        version,
        name, breed, sex, age_months: ageMonths, tag_id: tagId, active, lifecycle,
        reason: editReason.trim(),
      });
      if (res && (res as { error?: string }).error) {
        setToast({ msg: (res as { error: string }).error, fail: true });
        setSaving(false);
        return; // keep drawer open on failure
      }
      setToast({ msg: "Goat updated" });
      setEditing(false);
      setDirty(false);
      reload();
      onEdited?.();
    } catch (err) {
      const msg = err instanceof Error && err.message.includes("409") ? "This goat was modified by someone else. Reload and retry." : "Save failed";
      setToast({ msg, fail: true });
    }
    setSaving(false);
  }

  async function createOverride() {
    if (ovReason.trim().length < 3) {
      setToast({ msg: "A reason (min 3 chars) is required", fail: true });
      return;
    }
    setSaving(true);
    try {
      await apiPost(`/goats/${goatId}/health-overrides`, {
        status: ovStatus, suspectedCondition: ovCondition, reason: ovReason.trim(),
      });
      setToast({ msg: "Manual health override created" });
      setOvReason("");
      reload();
      onEdited?.();
    } catch {
      setToast({ msg: "Could not create override", fail: true });
    }
    setSaving(false);
  }

  async function clearOverride(overrideId: string) {
    setSaving(true);
    try {
      await apiPost(`/goats/${goatId}/health-overrides/${overrideId}/clear`);
      setToast({ msg: "Override cleared — model status restored" });
      reload();
      onEdited?.();
    } catch {
      setToast({ msg: "Could not clear override", fail: true });
    }
    setSaving(false);
  }

  async function verifyPresence() {
    const reason = window.prompt("Reason for manual presence verification (required):");
    if (!reason || reason.trim().length < 3) return;
    setSaving(true);
    try {
      await apiPost(`/goats/${goatId}/presence-verifications`, { reason: reason.trim() });
      setToast({ msg: "Manual presence recorded (Last Scan unchanged)" });
      reload();
      onEdited?.();
    } catch {
      setToast({ msg: "Could not record verification", fail: true });
    }
    setSaving(false);
  }

  const reduced = prefersReducedMotion();
  const override = hist?.activeHealthOverride ?? null;
  const effective = hist?.effectiveHealthStatus ?? hist?.goat.health_status;
  const modelStatus = hist?.goat.health_status;

  // Warn before closing with unsaved edits.
  function requestClose() {
    if (editing && hasChanges && !window.confirm("Discard unsaved changes?")) return;
    onClose();
  }

  return (
    <motion.div
      className="drawer"
      role="dialog"
      aria-label={`Goat ${goatId} profile`}
      initial={reduced ? { opacity: 0 } : { x: 60, opacity: 0 }}
      animate={{ x: 0, opacity: 1 }}
      exit={reduced ? { opacity: 0 } : { x: 60, opacity: 0 }}
      transition={motionTokens.spring.gentle}
    >
      <button className="close" onClick={requestClose} aria-label="Close">×</button>
      {!hist && <p className="loading">Loading history…</p>}
      {hist && (
        <>
          <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", marginBottom: 4 }}>
            <h2 style={{ margin: 0 }}>{hist.goat.goat_id} — {editing ? name : hist.goat.name}</h2>
            <GoatBreedBadge breed={hist.goat.breed} size={22} showLabel />
          </div>

          {/* Effective vs model status */}
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
            <Badge tone={statusColor({ ...hist.goat, health_status: (effective ?? "unknown") as never })}>
              {`Effective: ${(effective ?? "unknown").toUpperCase()}`}
            </Badge>
            <Badge tone={statusColor(hist.goat)}>{`Model: ${(modelStatus ?? "unknown").toUpperCase()}`}</Badge>
            <Badge tone={statusColor({ ...hist.goat, health_status: (effective ?? "unknown") as never })}>
              {hist.goat.presence_status}
            </Badge>
            {override && <Badge tone="red">Manual override by {override.createdBy}</Badge>}
          </div>
          {override && (
            <p className="note">
              Source: manual override by {override.createdBy} at {new Date(override.createdAt).toLocaleString()} — “{override.reason}”
            </p>
          )}

          {hist.goat.pregnant && (
            <div className={`gest-pred-box ${(150 - (hist.goat.days_pregnant ?? 0)) <= 7 ? "urgent" : ""}`} style={{ marginTop: 10 }}>
              <div className="gest-pred-head">
                <strong>Gestation: Day {hist.goat.days_pregnant ?? 0} / 150</strong>
                <span className="preg-chip">
                  {Math.max(0, 150 - (hist.goat.days_pregnant ?? 0)) <= 7
                    ? `1-WEEK PRE-KIDDING ALERT (${Math.max(0, 150 - (hist.goat.days_pregnant ?? 0))}d left)`
                    : `${Math.max(0, 150 - (hist.goat.days_pregnant ?? 0))}d to due date`}
                </span>
              </div>
              <div style={{ height: 6, borderRadius: 999, background: "rgba(15,23,42,0.12)", overflow: "hidden", marginTop: 6 }}>
                <div
                  style={{
                    height: "100%",
                    width: `${Math.min(100, Math.round(((hist.goat.days_pregnant ?? 0) / 150) * 100))}%`,
                    background: Math.max(0, 150 - (hist.goat.days_pregnant ?? 0)) <= 7 ? "#e11d48" : "#ec4899",
                  }}
                />
              </div>
            </div>
          )}

          {/* ---------- Identity (view / edit) ---------- */}
          <div className="section-title">Identity</div>
          {!editing ? (
            <dl className="kv">
              <dt>Name</dt><dd>{hist.goat.name}</dd>
              <dt>Breed</dt><dd>{hist.goat.breed}</dd>
              <dt>Sex / Age</dt><dd>{hist.goat.sex}, {hist.goat.age_months} months</dd>
              <dt>RFID tag</dt><dd>{hist.goat.tag_id}</dd>
              <dt>Lifecycle</dt><dd>{(hist.goat.restriction && LIFECYCLE_LABEL[hist.goat.restriction]) ?? hist.goat.restriction ?? "Active"}</dd>
              <dt>Active</dt><dd>{hist.goat.active ? "yes" : "no"}</dd>
            </dl>
          ) : (
            <div className="toolbar" style={{ flexDirection: "column", alignItems: "stretch" }}>
              <label>Name<input value={name} onChange={(e) => { setName(e.target.value); setDirty(true); }} /></label>
              <label>Breed<input value={breed} onChange={(e) => { setBreed(e.target.value); setDirty(true); }} /></label>
              <label>Sex
                <select value={sex} onChange={(e) => { setSex(e.target.value); setDirty(true); }}>
                  <option value="Female">Female</option><option value="Male">Male</option>
                </select>
              </label>
              <label>Age (months)
                <input type="number" min={0} max={600} value={ageMonths}
                  onChange={(e) => { setAgeMonths(Math.max(0, Math.floor(Number(e.target.value) || 0))); setDirty(true); }} />
              </label>
              <label>RFID tag
                <input value={tagId} onChange={(e) => { setTagId(e.target.value); setDirty(true); if (!confirmRfid) setConfirmRfid(true); }} />
                {confirmRfid && tagId !== hist.goat.tag_id && (
                  <span className="note">Reassigning an RFID tag affects scan association. Confirm this is intentional.</span>
                )}
              </label>
              <label>Lifecycle status
                <select value={lifecycle} onChange={(e) => { setLifecycle(e.target.value); setDirty(true); }}>
                  {Object.entries(LIFECYCLE_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                </select>
              </label>
              <label style={{ display: "flex", gap: 8, alignItems: "center" }}>
                <input type="checkbox" checked={active} onChange={(e) => { setActive(e.target.checked); setDirty(true); }} />
                Active (monitored)
              </label>
            </div>
          )}

          {/* ---------- Operational status ---------- */}
          <div className="section-title">Operational status</div>
          {!editing && (
            <>
              <dl className="kv">
                <dt>Effective status</dt><dd>{String(effective)}</dd>
                <dt>Model status</dt><dd>{String(modelStatus)}</dd>
                <dt>Suspected</dt><dd>{String(hist.effectiveSuspectedCondition ?? hist.goat.suspected_condition).replace("_", " ")}</dd>
              </dl>
              {(canEditGoat || user?.role === "supervisor") && (
                <div className="toolbar">
                  <button className="act" onClick={verifyPresence} disabled={saving} title="Record manual presence without touching Last Scan">
                    Confirm goat physically present
                  </button>
                </div>
              )}
              <p className="note">Manual verification does not create an RFID scan and never modifies Last Scan or sensor history.</p>
            </>
          )}

          {/* ---------- Health override ---------- */}
          <div className="section-title">Health override</div>
          {override ? (
            <div className="alert-row">
              <Badge tone="red">ACTIVE OVERRIDE</Badge>
              <div className="meta">Status: {override.status} · Suspected: {override.suspectedCondition.replace("_", " ")}</div>
              <div className="meta">By {override.createdBy} at {new Date(override.createdAt).toLocaleString()}{override.expiresAt ? ` · expires ${new Date(override.expiresAt).toLocaleString()}` : ""}</div>
              <div className="meta">Reason: {override.reason}</div>
              {canEditGoat && <button className="act" onClick={() => clearOverride(override.overrideId)} disabled={saving}>Clear override</button>}
            </div>
          ) : (
            <p className="note">No manual override. Effective status comes from the latest reliable model result.</p>
          )}
          {canEditGoat && !editing && (
            <div className="toolbar" style={{ flexDirection: "column", alignItems: "stretch" }}>
              <label>Override status
                <select value={ovStatus} onChange={(e) => setOvStatus(e.target.value)}>
                  <option value="sick">Sick</option><option value="critical">Critical</option><option value="healthy">Healthy</option>
                </select>
              </label>
              <label>Suspected condition
                <select value={ovCondition} onChange={(e) => setOvCondition(e.target.value)}>
                  <option value="none">None</option><option value="anemia">Anemia</option>
                  <option value="orf">Orf</option><option value="pneumonia_risk">Pneumonia risk</option>
                  <option value="unknown">Unknown</option>
                </select>
              </label>
              <label>Reason (required)
                <input value={ovReason} onChange={(e) => setOvReason(e.target.value)} placeholder="e.g. Veterinary inspection found…" />
              </label>
              <button className="act primary" onClick={createOverride} disabled={saving || ovReason.trim().length < 3}>
                Create manual override
              </button>
            </div>
          )}

          {/* ---------- Save / cancel bar (edit mode) ---------- */}
          {editing && (
            <>
              <div className="section-title">Save changes</div>
              <label>Audit reason (required)
                <input value={editReason} onChange={(e) => setEditReason(e.target.value)} placeholder="Why are these fields changing?" />
              </label>
              <div className="toolbar">
                <button className="act primary" onClick={save} disabled={saving || !hasChanges || editReason.trim().length < 3}>
                  {saving ? "Saving…" : "Save"}
                </button>
                <button className="act" onClick={requestClose} disabled={saving}>Cancel</button>
                {!hasChanges && <span className="meta">No changes yet</span>}
              </div>
            </>
          )}

          {/* ---------- Audit history ---------- */}
          <div className="section-title">Audit history</div>
          {hist.audit && hist.audit.length > 0 ? (
            hist.audit.slice(0, 12).map((a) => (
              <div key={a.audit_id} className="alert-row">
                <div className="meta">{a.action.replace(/_/g, " ")} · by {a.username} ({a.role}) · {new Date(a.created_at).toLocaleString()}</div>
                {a.field && <div className="meta">{a.field}: {a.previous_value ?? "—"} → {a.new_value ?? "—"}</div>}
                {a.reason && <div className="meta">Reason: {a.reason}</div>}
              </div>
            ))
          ) : (
            <p className="note">No edits recorded yet. Every change made here is logged.</p>
          )}

          {/* ---------- Edit entry point ---------- */}
          <div className="toolbar" style={{ marginTop: 12 }}>
            {canEditGoat ? (
              !editing && <button className="act primary" onClick={startEditing}>Edit goat parameters</button>
            ) : (
              <p className="note">Your role ({user?.role}) has read-only access to goat parameters.</p>
            )}
          </div>

          {/* ---------- Read-only history (sensor & ML) ---------- */}
          <div className="section-title">Temperature trend (read-only)</div>
          <TempTrend scans={hist.scans} />

          <div className="section-title">Scan timeline (read-only)</div>
          {hist.scans.slice(0, 10).map((s) => (
            <div key={s.scan_id} className="alert-row">
              <strong>{new Date(s.time_scan).toLocaleString()}</strong>
              <div className="meta">{s.scan_id} · {s.scan_status} · {s.temperature_c != null ? `${s.temperature_c.toFixed(1)}°C` : "no IR"} · FAMACHA {s.famacha_score ?? "–"}</div>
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
            </div>
          ))}

          <div className="section-title">Manual presence verifications</div>
          {hist.presenceVerifications && hist.presenceVerifications.length > 0 ? (
            hist.presenceVerifications.slice(0, 5).map((v) => (
              <div key={v.verificationId} className="alert-row">
                <div className="meta">Verified present by {v.createdBy} · {new Date(v.createdAt).toLocaleString()}</div>
                <div className="meta">Reason: {v.reason}</div>
              </div>
            ))
          ) : (
            <p className="note">No manual verifications recorded.</p>
          )}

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
          <p className="note">Sensor readings, ML confidence scores, FAMACHA predictions and scan history are read-only and cannot be edited.</p>
        </>
      )}

      {/* toast */}
      <AnimatePresence>
        {toast && (
          <motion.div
            className="toast"
            role="status"
            initial={reduced ? { opacity: 0 } : { opacity: 0, y: 24, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0 }}
            transition={motionTokens.spring.gentle}
            style={{ background: toast.fail ? "rgba(229,69,69,0.12)" : undefined, borderColor: toast.fail ? "var(--critical)" : undefined }}
          >
            <span>{toast.msg}</span>
            <button className="act" onClick={() => setToast(null)}>Dismiss</button>
          </motion.div>
        )}
      </AnimatePresence>
    </motion.div>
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
    <svg width={w} height={h} style={{ background: "var(--surface-elevated)", borderRadius: 8 }} role="img" aria-label="Temperature trend">
      <path d={path} fill="none" stroke="#3a8288" strokeWidth={2} />
      {temps.map((t, i) => {
        const x = (i / (temps.length - 1)) * (w - 20) + 10;
        const y = h - 10 - ((t - min) / (max - min)) * (h - 20);
        return <circle key={i} cx={x} cy={y} r={2.5} fill="#1e464a" />;
      })}
    </svg>
  );
}
