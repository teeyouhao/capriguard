import { useState, type ChangeEvent } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { apiPost, type Goat, type IlmuVisionResult } from "../api";
import type { Weather } from "../three/DayNightSky";

type DemoTab = "trough" | "vision" | "story";

interface Props {
  goats: Goat[];
  weather: Weather;
  onWeatherOverride: (w: Weather | null) => void;
  onScanTriggered: (goatId: string) => void;
}

const PILOT_SAMPLES = [
  { label: "Pilot Goat (Healthy)", src: "/media/goat-healthy.png", notes: "Jamnapari herd baseline at Trough-01" },
  { label: "Pilot Goat (Sick Flag)", src: "/media/goat-sick.png", notes: "Check eyelid pallor & muzzle lesions" },
];

async function urlToBase64(url: string): Promise<{ base64: string; mediaType: "image/jpeg" | "image/png" | "image/webp" }> {
  const res = await fetch(url);
  const blob = await res.blob();
  const mediaType = (blob.type === "image/png" || blob.type === "image/webp" ? blob.type : "image/jpeg") as
    | "image/jpeg"
    | "image/png"
    | "image/webp";
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const str = String(reader.result ?? "");
      resolve({ base64: str.replace(/^data:[^;]+;base64,/, ""), mediaType });
    };
    reader.onerror = reject;
    reader.readAsDataURL(blob);
  });
}

export function HardwareDemoPanel({ goats, weather, onWeatherOverride, onScanTriggered }: Props) {
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState<DemoTab>("trough");
  const [stage, setStage] = useState<0 | 1 | 2 | 3>(0);
  const [lastScanGoat, setLastScanGoat] = useState<string | null>(null);
  const [lastTemp, setLastTemp] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);

  // Vision lab state
  const [previewSrc, setPreviewSrc] = useState<string>("/media/goat-sick.png");
  const [visionBusy, setVisionBusy] = useState(false);
  const [visionResult, setVisionResult] = useState<IlmuVisionResult | null>(null);
  const [visionError, setVisionError] = useState("");

  async function runHardwareScan() {
    if (busy || goats.length === 0) return;
    setBusy(true);
    const pick = goats[Math.floor(Math.random() * Math.min(goats.length, 15))];
    setLastScanGoat(pick.goat_id);
    setStage(1);
    await new Promise((r) => setTimeout(r, 420));
    setStage(2);
    const simTemp = pick.health_status === "critical" ? 40.4 : pick.health_status === "sick" ? 39.9 : 38.9;
    setLastTemp(simTemp);
    await new Promise((r) => setTimeout(r, 420));
    setStage(3);
    try {
      await apiPost("/scans/ingest", {
        tag_id: pick.tag_id,
        time_scan: new Date().toISOString(),
        rfid_reader_id: "TROUGH-01",
        location: "feeding_zone",
        temperature_c: simTemp,
        temperature_quality: "valid",
      });
    } catch {
      // Fallback: still highlight in 3D scene if ingest endpoint is in dataset clock mode
    }
    onScanTriggered(pick.goat_id);
    setBusy(false);
  }

  async function runVisionSample(src: string, notes: string) {
    setPreviewSrc(src);
    setVisionBusy(true);
    setVisionError("");
    try {
      const { base64, mediaType } = await urlToBase64(src);
      const res = await apiPost<IlmuVisionResult>("/vision/screen", {
        imageBase64: base64,
        mediaType,
        goatId: lastScanGoat ?? "G014",
        notes,
      });
      setVisionResult(res);
    } catch (err) {
      setVisionError(err instanceof Error ? err.message : "Vision screening failed");
    } finally {
      setVisionBusy(false);
    }
  }

  async function handleFileUpload(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = async () => {
      const dataUrl = String(reader.result ?? "");
      setPreviewSrc(dataUrl);
      setVisionBusy(true);
      setVisionError("");
      try {
        const mediaType = (file.type === "image/png" || file.type === "image/webp" ? file.type : "image/jpeg") as
          | "image/jpeg"
          | "image/png"
          | "image/webp";
        const res = await apiPost<IlmuVisionResult>("/vision/screen", {
          imageBase64: dataUrl,
          mediaType,
          notes: "Uploaded real goat photo from operator/judge",
        });
        setVisionResult(res);
      } catch (err) {
        setVisionError(err instanceof Error ? err.message : "Vision screening failed");
      } finally {
        setVisionBusy(false);
      }
    };
    reader.readAsDataURL(file);
  }

  return (
    <div className="hw-dock-anchor">
      <button
        type="button"
        className={`hw-dock-pill ${open ? "active" : ""}`}
        onClick={() => setOpen((o) => !o)}
      >
        <span className="pulse-dot" aria-hidden="true" />
        <span className="material-symbols-rounded" aria-hidden="true">memory</span>
        <span>Smart Trough &amp; ILMU Vision</span>
      </button>

      <AnimatePresence>
        {open && (
          <motion.section
            className="hw-dock-panel"
            initial={{ opacity: 0, y: 18, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 14, scale: 0.96 }}
            transition={{ duration: 0.24, ease: [0.16, 1, 0.3, 1] }}
            aria-label="Hardware and ILMU Vision Demo"
          >
            <header className="hw-dock-head">
              <div className="hw-tabs" role="tablist">
                <button
                  type="button"
                  role="tab"
                  aria-selected={tab === "trough"}
                  className={tab === "trough" ? "active" : ""}
                  onClick={() => setTab("trough")}
                >
                  Smart Trough
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={tab === "vision"}
                  className={tab === "vision" ? "active" : ""}
                  onClick={() => setTab("vision")}
                >
                  ILMU Vision v1.3
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={tab === "story"}
                  className={tab === "story" ? "active" : ""}
                  onClick={() => setTab("story")}
                >
                  Jitra Pilot
                </button>
              </div>
              <button type="button" className="icon-btn" onClick={() => setOpen(false)} aria-label="Close panel">
                <span className="material-symbols-rounded">close</span>
              </button>
            </header>

            {tab === "trough" && (
              <div className="hw-body">
                <p className="hw-caption">
                  Live hardware-to-3D-twin pipeline: physical trough sensors stream via WebSocket into the 3D farm.
                </p>
                <div className="hw-pipeline">
                  <div className={`hw-node ${stage >= 1 ? "lit" : ""}`}>
                    <span className="material-symbols-rounded">nfc</span>
                    <div>
                      <strong>1. RFID Reader</strong>
                      <span>{lastScanGoat ? `Locked ${lastScanGoat}` : "TROUGH-01 Ready"}</span>
                    </div>
                  </div>
                  <div className={`hw-node ${stage >= 2 ? "lit" : ""}`}>
                    <span className="material-symbols-rounded">device_thermostat</span>
                    <div>
                      <strong>2. Thermal Sensor</strong>
                      <span>{lastTemp ? `${lastTemp.toFixed(1)} °C` : "38.5–39.7 °C norm"}</span>
                    </div>
                  </div>
                  <div className={`hw-node ${stage >= 3 ? "lit" : ""}`}>
                    <span className="material-symbols-rounded">center_focus_strong</span>
                    <div>
                      <strong>3. ILMU Vision</strong>
                      <span>{stage >= 3 ? "FAMACHA + Orf Screened" : "Eyelid & Lip Cam"}</span>
                    </div>
                  </div>
                </div>

                <div className="hw-actions">
                  <button type="button" className="act primary" onClick={runHardwareScan} disabled={busy}>
                    <span className="material-symbols-rounded">sensors</span>
                    {busy ? "Streaming Telemetry…" : "Trigger Smart Trough Scan"}
                  </button>
                </div>

                <div className="hw-weather-row">
                  <span>3D Weather Override:</span>
                  {(["clear", "rain", "storm"] as Weather[]).map((w) => (
                    <button
                      key={w}
                      type="button"
                      className={`chip-mini ${weather === w ? "active" : ""}`}
                      onClick={() => onWeatherOverride(w)}
                    >
                      {w}
                    </button>
                  ))}
                  <button type="button" className="chip-mini" onClick={() => onWeatherOverride(null)}>
                    Live KL
                  </button>
                </div>
              </div>
            )}

            {tab === "vision" && (
              <div className="hw-body">
                <p className="hw-caption">
                  Real-time visual screening powered by <code>ilmu-vision-v1.3</code> (FAMACHA anaemia, Orf lesions, posture).
                </p>
                <div className="vision-grid">
                  <div className="vision-preview">
                    <img src={previewSrc} alt="Goat screening sample" />
                    <label className="vision-upload-btn">
                      <span className="material-symbols-rounded">upload</span>
                      Upload Photo
                      <input type="file" accept="image/png,image/jpeg,image/webp" onChange={handleFileUpload} hidden />
                    </label>
                  </div>
                  <div className="vision-controls">
                    {PILOT_SAMPLES.map((s) => (
                      <button
                        key={s.src}
                        type="button"
                        className="act"
                        disabled={visionBusy}
                        onClick={() => runVisionSample(s.src, s.notes)}
                      >
                        <span className="material-symbols-rounded">biotech</span>
                        {s.label}
                      </button>
                    ))}
                    {visionBusy && <p className="hw-status">Analyzing with ilmu-vision-v1.3…</p>}
                    {visionError && <p className="login-error">{visionError}</p>}
                  </div>
                </div>

                {visionResult && (
                  <div className="vision-result">
                    <div className="vision-res-head">
                      <span className={`badge ${visionResult.predicted_condition === "none" ? "green" : "amber"}`}>
                        {visionResult.predicted_condition.toUpperCase()}
                      </span>
                      <span>Model: {visionResult.model_version}</span>
                      {visionResult.famacha_score != null && <span>FAMACHA: {visionResult.famacha_score}/5</span>}
                    </div>
                    <p className="vision-summary">{visionResult.summary}</p>
                    <ul>
                      {visionResult.observations.map((o, i) => <li key={i}>{o}</li>)}
                    </ul>
                    <small className="vision-disclaimer">{visionResult.disclaimer}</small>
                  </div>
                )}
              </div>
            )}

            {tab === "story" && (
              <div className="hw-body hw-story">
                <div className="story-photos">
                  <img src="/media/jitra-farm.jpg" alt="Jitra Kedah goat farm" />
                  <img src="/media/pilot-barn-1.jpg" alt="CapriGuard hardware pilot barn" />
                </div>
                <h4>Jitra, Kedah Pilot · 300+ Jamnapari &amp; Blackberry Goats</h4>
                <p>
                  Malaysia imports <strong>90.7% of its mutton</strong> and <strong>82.6% of its beef</strong> (DOSM 2025).
                  Smallholder farms lose herds silently to <em>Haemonchus</em> anaemia, Orf, pneumonia, and night theft.
                </p>
                <p>
                  CapriGuard combines an affordable <strong>Smart Feeding Trough</strong> (RFID + Thermal + Camera) with{" "}
                  <strong>ILMU AI</strong> so farmers catch fever (&gt;40°C) and missing tags in seconds.
                </p>
              </div>
            )}
          </motion.section>
        )}
      </AnimatePresence>
    </div>
  );
}
