// Built with ILMUcode — Goat Control Center (Gestation AI, Registry, Health)
import { useEffect, useState, type FormEvent } from "react";
import { apiGet, apiPatch, apiPost, type GestationAlert, type GestationPredictionResult, type Goat } from "../api";
import { useAuth } from "../auth/AuthContext";
import { GoatBreedBadge } from "./GoatBreedBadge";

type HubTab = "gestation" | "registry" | "health";

/**
 * dashboard.html-inspired Goat Control Center:
 *  - Gestation: 150-day pregnancy editor + 1-Week Pre-Kidding Alerts + ILMU AI Prediction
 *  - Registry: Register new goat (with Breed Gradient selector & Pregnant option)
 *  - Health: Quick clinical status override
 */
export function GoatControlCenter({
  goats,
  onUpdated,
  onSelectGoat,
}: {
  goats: Goat[];
  onUpdated: () => void;
  onSelectGoat?: (goatId: string) => void;
}) {
  const { canEditGoat } = useAuth();
  const [tab, setTab] = useState<HubTab>("gestation");
  const [gestAlerts, setGestAlerts] = useState<GestationAlert[]>([]);
  const [selectedId, setSelectedId] = useState<string>("G009");
  const [pregnantFlag, setPregnantFlag] = useState(true);
  const [daysPregnant, setDaysPregnant] = useState(144);
  const [prediction, setPrediction] = useState<GestationPredictionResult | null>(null);
  const [predBusy, setPredBusy] = useState(false);

  // Registry state
  const [regName, setRegName] = useState("");
  const [regTag, setRegTag] = useState("");
  const [regBreed, setRegBreed] = useState("Jamnapari");
  const [regSex, setRegSex] = useState("Female");
  const [regAge, setRegAge] = useState(24);
  const [regPregnant, setRegPregnant] = useState(false);
  const [regDays, setRegDays] = useState(0);

  // Health state
  const [healthStatus, setHealthStatus] = useState<"healthy" | "sick" | "critical">("sick");
  const [healthReason, setHealthReason] = useState("");
  const [msg, setMsg] = useState("");

  useEffect(() => {
    apiGet<{ alerts: GestationAlert[] }>("/gestation/alerts")
      .then((d) => setGestAlerts(d.alerts))
      .catch(() => {});
  }, [goats]);

  useEffect(() => {
    const g = goats.find((x) => x.goat_id === selectedId);
    if (g) {
      setPregnantFlag(Boolean(g.pregnant));
      setDaysPregnant(g.days_pregnant ?? 0);
    }
  }, [selectedId, goats]);

  async function saveGestation(e: FormEvent) {
    e.preventDefault();
    const g = goats.find((x) => x.goat_id === selectedId);
    if (!g) return;
    setMsg("");
    try {
      await apiPatch(`/goats/${g.goat_id}`, {
        version: g.version ?? 1,
        pregnant: pregnantFlag,
        days_pregnant: pregnantFlag ? daysPregnant : 0,
        reason: "Gestational state updated in Goat Control Center",
      });
      setMsg(`Updated ${g.goat_id} gestation (${pregnantFlag ? `Day ${daysPregnant}/150` : "Not pregnant"}).`);
      onUpdated();
    } catch (err) {
      setMsg(err instanceof Error ? err.message : "Could not update gestation.");
    }
  }

  async function runPrediction(id = selectedId) {
    setPredBusy(true);
    setMsg("");
    try {
      const res = await apiPost<GestationPredictionResult>("/gestation/predict", { goat_id: id });
      setPrediction(res);
    } catch (err) {
      setMsg(err instanceof Error ? err.message : "Prediction failed");
    } finally {
      setPredBusy(false);
    }
  }

  async function submitRegister(e: FormEvent) {
    e.preventDefault();
    if (!regName.trim() || !regTag.trim()) return;
    setMsg("");
    try {
      const created = await apiPost<Goat>("/goats", {
        name: regName.trim(),
        tag_id: regTag.trim(),
        breed: regBreed,
        sex: regSex,
        age_months: regAge,
        pregnant: regSex === "Female" ? regPregnant : false,
        days_pregnant: regSex === "Female" && regPregnant ? regDays : 0,
      });
      setMsg(`Registered ${created.goat_id} (${created.name}).`);
      setRegName("");
      setRegTag("");
      onUpdated();
    } catch (err) {
      setMsg(err instanceof Error ? err.message : "Registration failed");
    }
  }

  async function submitHealthOverride(e: FormEvent) {
    e.preventDefault();
    if (!healthReason.trim()) return;
    setMsg("");
    try {
      await apiPost(`/goats/${selectedId}/override`, {
        health_status: healthStatus,
        reason: healthReason.trim(),
      });
      setMsg(`Health status overridden for ${selectedId} → ${healthStatus.toUpperCase()}.`);
      setHealthReason("");
      onUpdated();
    } catch (err) {
      setMsg(err instanceof Error ? err.message : "Health override failed");
    }
  }

  const urgentAlerts = gestAlerts.filter((a) => a.pre_kidding_alert);

  return (
    <section className="control-center-card" aria-label="Goat Control Center">
      <header className="cc-head">
        <div>
          <h3>Goat Control Center</h3>
          <p className="cc-sub">Registry, 150-day Gestation AI &amp; 1-Week Pre-Kidding Watch</p>
        </div>
        <div className="hw-tabs" role="tablist">
          <button type="button" role="tab" aria-selected={tab === "gestation"} className={tab === "gestation" ? "active" : ""} onClick={() => setTab("gestation")}>
            Gestation {urgentAlerts.length > 0 && <span className="cc-pill-warn">{urgentAlerts.length}</span>}
          </button>
          <button type="button" role="tab" aria-selected={tab === "registry"} className={tab === "registry" ? "active" : ""} onClick={() => setTab("registry")}>
            Registry
          </button>
          <button type="button" role="tab" aria-selected={tab === "health"} className={tab === "health" ? "active" : ""} onClick={() => setTab("health")}>
            Health
          </button>
        </div>
      </header>

      {/* 1-Week Pre-Kidding Notification Banner */}
      {urgentAlerts.length > 0 && (
        <div className="kidding-alert-banner" role="status">
          <span className="material-symbols-rounded" aria-hidden="true">notifications_active</span>
          <div>
            <strong>1-Week Pre-Kidding Alert:</strong>{" "}
            {urgentAlerts.map((a) => `${a.goat_id} (${a.days_remaining}d left, due ${a.expected_due_date})`).join(" · ")}
          </div>
          <button
            type="button"
            className="chip-mini active"
            onClick={() => {
              setSelectedId(urgentAlerts[0].goat_id);
              setTab("gestation");
              void runPrediction(urgentAlerts[0].goat_id);
              onSelectGoat?.(urgentAlerts[0].goat_id);
            }}
          >
            AI Forecast
          </button>
        </div>
      )}

      {tab === "gestation" && (
        <div className="cc-body">
          <form className="cc-form-grid" onSubmit={saveGestation}>
            <label>
              Target Goat
              <select value={selectedId} onChange={(e) => setSelectedId(e.target.value)}>
                {goats.map((g) => (
                  <option key={g.goat_id} value={g.goat_id}>
                    {g.goat_id} · {g.name} ({g.breed}){g.pregnant ? ` — Pregnant ${g.days_pregnant ?? 0}d` : ""}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Pregnancy Status
              <select value={pregnantFlag ? "YES" : "NO"} onChange={(e) => setPregnantFlag(e.target.value === "YES")}>
                <option value="YES">YES (Pregnant)</option>
                <option value="NO">NO</option>
              </select>
            </label>
            <label>
              Days Pregnant (150d term)
              <input
                type="number"
                min={0}
                max={165}
                value={pregnantFlag ? daysPregnant : 0}
                disabled={!pregnantFlag}
                onChange={(e) => setDaysPregnant(parseInt(e.target.value, 10) || 0)}
              />
            </label>
            <div className="cc-btn-row">
              {canEditGoat && (
                <button type="submit" className="act primary">Update Gestational State</button>
              )}
              <button type="button" className="act" onClick={() => void runPrediction()} disabled={predBusy}>
                {predBusy ? "Predicting…" : "Run ILMU Maternity AI"}
              </button>
            </div>
          </form>

          {prediction && (
            <div className={`gest-pred-box gest-pred-enhanced ${prediction.pre_kidding_alert ? "urgent" : ""}`}>
              <div className="gest-pred-head">
                <div className="gest-pred-title">
                  <span className="material-symbols-rounded" aria-hidden="true">
                    {prediction.pre_kidding_alert ? "emergency_home" : "pregnant_woman"}
                  </span>
                  <strong>{prediction.goat_id} · Day {prediction.days_pregnant}/150</strong>
                </div>
                <span className={`preg-chip ${prediction.pre_kidding_alert ? "urgent" : ""}`}>
                  {prediction.pre_kidding_alert ? `1-WEEK WATCH · ${prediction.days_remaining}d left` : `Due ${prediction.expected_due_date}`}
                </span>
                <span className="model-pill">{prediction.model_version}</span>
              </div>
              <div className="maternity-bar-track" style={{ margin: "6px 0 10px" }}>
                <div
                  className={`maternity-bar-fill ${prediction.pre_kidding_alert ? "urgent" : ""}`}
                  style={{ width: `${Math.min(100, Math.round((prediction.days_pregnant / 150) * 100))}%` }}
                />
              </div>
              <p className="gest-pred-summary">{prediction.summary}</p>
              <ul className="gest-pred-checklist">
                {prediction.checklist.map((item, i) => (
                  <li key={i}>
                    <span className="material-symbols-rounded" aria-hidden="true">check_circle</span>
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
              <small>{prediction.disclaimer}</small>
            </div>
          )}
        </div>
      )}

      {tab === "registry" && (
        <form className="cc-form-grid" onSubmit={submitRegister}>
          <label>
            Goat Name *
            <input type="text" placeholder="e.g. Melur 31" value={regName} onChange={(e) => setRegName(e.target.value)} required />
          </label>
          <label>
            RFID Tag *
            <input type="text" placeholder="e.g. RFID-0031" value={regTag} onChange={(e) => setRegTag(e.target.value)} required />
          </label>
          <label>
            <span className="cc-label-row">Breed <GoatBreedBadge breed={regBreed} size={18} /></span>
            <select value={regBreed} onChange={(e) => setRegBreed(e.target.value)}>
              <option value="Jamnapari">Jamnapari (Brown)</option>
              <option value="Blackberry">Blackberry (Black)</option>
              <option value="Jamnapari Mix">Jamnapari Mix (Mixed)</option>
              <option value="Boer Mix">Boer Mix (Mixed)</option>
              <option value="Katjang Mix">Katjang Mix (Mixed)</option>
            </select>
          </label>
          <label>
            Sex &amp; Age (months)
            <div style={{ display: "flex", gap: 6 }}>
              <select value={regSex} onChange={(e) => setRegSex(e.target.value)}>
                <option value="Female">Female</option>
                <option value="Male">Male</option>
              </select>
              <input type="number" min={1} max={240} value={regAge} onChange={(e) => setRegAge(parseInt(e.target.value, 10) || 12)} />
            </div>
          </label>
          {regSex === "Female" && (
            <label className="consent-check" style={{ gridColumn: "1 / -1" }}>
              <input type="checkbox" checked={regPregnant} onChange={(e) => setRegPregnant(e.target.checked)} />
              <span>Pregnant at registration</span>
              {regPregnant && (
                <input
                  type="number"
                  min={1}
                  max={155}
                  value={regDays}
                  onChange={(e) => setRegDays(parseInt(e.target.value, 10) || 1)}
                  placeholder="Days"
                  style={{ width: 80, marginLeft: 8 }}
                />
              )}
            </label>
          )}
          <button type="submit" className="act primary" disabled={!canEditGoat}>
            Register Goat
          </button>
        </form>
      )}

      {tab === "health" && (
        <form className="cc-form-grid" onSubmit={submitHealthOverride}>
          <label>
            Target Goat
            <select value={selectedId} onChange={(e) => setSelectedId(e.target.value)}>
              {goats.map((g) => (
                <option key={g.goat_id} value={g.goat_id}>{g.goat_id} · {g.name}</option>
              ))}
            </select>
          </label>
          <label>
            Clinical Status
            <select value={healthStatus} onChange={(e) => setHealthStatus(e.target.value as "healthy" | "sick" | "critical")}>
              <option value="healthy">Healthy</option>
              <option value="sick">Sick / Fever</option>
              <option value="critical">Critical ICU</option>
            </select>
          </label>
          <label style={{ gridColumn: "1 / -1" }}>
            Reason *
            <input type="text" placeholder="e.g. Manual temp check 40.2C at trough" value={healthReason} onChange={(e) => setHealthReason(e.target.value)} required />
          </label>
          <button type="submit" className="act primary" disabled={!canEditGoat}>
            Apply Health Override
          </button>
        </form>
      )}

      {msg && <p className="checkin-msg" style={{ marginTop: 8 }}>{msg}</p>}
    </section>
  );
}
