import { useEffect, useState } from "react";
import { apiGet, type Alert, type Goat, type ScanEvent } from "../api";

export function statusColor(goat: Goat): "green" | "amber" | "red" | "grey" {
  if (goat.presence_status === "missing" || goat.health_status === "critical") return "red";
  if (goat.health_status === "sick" || goat.presence_status === "overdue") return "amber";
  if (goat.health_status === "unknown") return "grey";
  return "green";
}

export function timeSince(iso: string | null, reference?: string): string {
  if (!iso) return "never";
  const ref = reference ? new Date(reference).getTime() : Date.now();
  const diff = Math.max(0, ref - new Date(iso).getTime());
  const h = Math.floor(diff / 3_600_000);
  const m = Math.floor((diff % 3_600_000) / 60_000);
  return h > 0 ? `${h}h ${m}m ago` : `${m}m ago`;
}

export function Badge({ tone, children }: { tone: string; children: React.ReactNode }) {
  return <span className={`badge ${tone}`}>{children}</span>;
}

export function GoatPanel({ goatId, onClose, datasetNow }: { goatId: string; onClose: () => void; datasetNow?: string }) {
  const [goat, setGoat] = useState<Goat | null>(null);
  const [latest, setLatest] = useState<ScanEvent | null>(null);
  const [error, setError] = useState(false);
  const [speaking, setSpeaking] = useState(false);

  useEffect(() => {
    apiGet<{ goat: Goat; latest_scan: ScanEvent | null }>(`/goats/${goatId}`)
      .then((d) => { setGoat(d.goat); setLatest(d.latest_scan); })
      .catch(() => setError(true));
    return () => {
      if (typeof window !== "undefined" && "speechSynthesis" in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, [goatId]);

  function toggleSpeak(text: string) {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
    if (speaking) {
      window.speechSynthesis.cancel();
      setSpeaking(false);
      return;
    }
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(text);
    utter.rate = 0.92;
    utter.onend = () => setSpeaking(false);
    utter.onerror = () => setSpeaking(false);
    setSpeaking(true);
    window.speechSynthesis.speak(utter);
  }

  if (error) return <div className="drawer"><button className="close" onClick={onClose}>×</button><p className="error">Failed to load goat.</p></div>;
  if (!goat) return <div className="drawer"><button className="close" onClick={onClose}>×</button><p className="loading">Loading…</p></div>;

  const recommendedAction =
    goat.health_status === "critical" ? "Arrange veterinary inspection immediately." :
    goat.health_status === "sick" ? "Arrange veterinary inspection." :
    goat.presence_status === "missing" ? "Inspect the enclosure and verify the scanning station. MIA is not proof of theft." :
    goat.presence_status === "overdue" ? "Encourage a visit to the scanning station." :
    "No action required.";

  const spokenSummary = `Goat ${goat.name}, ID ${goat.goat_id}. Health status: ${goat.health_status}. Presence: ${goat.presence_status}. ${
    latest?.temperature_c != null ? `Temperature ${latest.temperature_c.toFixed(1)} degrees Celsius. ` : ""
  }Recommended action: ${recommendedAction}`;

  const c = latest?.confidence_scores;
  const confRows = c
    ? [
        ["Healthy", c.healthy],
        ["Anemia", c.anemia],
        ["Orf", c.orf],
        ["Pneumonia Risk", c.pneumonia_risk],
      ] as const
    : [];

  return (
    <div className="drawer goat-drawer" aria-label={`Goat ${goat.goat_id}`}>
      <button className="close" onClick={onClose} aria-label="Close">×</button>
      <h2>{goat.goat_id} — {goat.name}</h2>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center", marginBottom: 8 }}>
        <Badge tone={statusColor(goat)}>{goat.presence_status.toUpperCase()}</Badge>
        <Badge tone={statusColor(goat)}>{goat.health_status.toUpperCase()}</Badge>
        {goat.suspected_condition !== "none" && <Badge tone="amber">Suspected {goat.suspected_condition.replace("_", " ")}</Badge>}
        <button
          type="button"
          className={`act listen-btn ${speaking ? "active" : ""}`}
          onClick={() => toggleSpeak(spokenSummary)}
          aria-label={speaking ? "Stop reading aloud" : "Listen to goat summary"}
        >
          <span className="material-symbols-rounded" aria-hidden="true">{speaking ? "stop_circle" : "volume_up"}</span>
          {speaking ? "Stop" : "Listen"}
        </button>
      </div>

      <dl className="kv">
        <dt>RFID tag</dt><dd>{goat.tag_id}</dd>
        <dt>Breed</dt><dd>{goat.breed}</dd>
        <dt>Sex / Age</dt><dd>{goat.sex}, {goat.age_months} months</dd>
        <dt>Owner</dt><dd>{goat.owner_id}</dd>
        <dt>Last Scan</dt><dd>{latest ? new Date(latest.time_scan).toLocaleString() : "never"}</dd>
        <dt>Time Since Scan</dt><dd>{timeSince(latest?.time_scan ?? null, datasetNow)}</dd>
        <dt>Temperature</dt><dd>{latest?.temperature_c != null ? `${latest.temperature_c.toFixed(1)} °C` : "n/a"}</dd>
        <dt>Temperature quality</dt><dd>{latest?.temperature_quality ?? "n/a"}</dd>
        <dt>Capture quality</dt><dd>{latest?.image_quality_score != null ? `${Math.round(latest.image_quality_score * 100)}%` : "n/a"}</dd>
        <dt>FAMACHA score</dt><dd>{latest?.famacha_score ?? "n/a"}</dd>
        <dt>Model</dt><dd>{latest?.model_version ?? "n/a"}</dd>
      </dl>

      {confRows.length > 0 && (
        <>
          <h3>AI Screening Confidence</h3>
          {confRows.map(([label, v]) => (
            <div className="confbar" key={label}>
              <span style={{ width: 110 }}>{label}</span>
              <span className="track"><span className="fill" style={{ width: `${Math.round(v * 100)}%` }} /></span>
              <span>{Math.round(v * 100)}%</span>
            </div>
          ))}
        </>
      )}

      {latest?.requires_review && <p className="note">Screening result requires veterinary review. AI confidence is not a diagnosis.</p>}
      <p className="note">
        Recommended action: {goat.health_status === "critical" ? "Arrange veterinary inspection immediately." :
        goat.health_status === "sick" ? "Arrange veterinary inspection." :
        goat.presence_status === "missing" ? "Inspect the enclosure and verify the scanning station. MIA is not proof of theft." :
        goat.presence_status === "overdue" ? "Encourage a visit to the scanning station." :
        "No action required."}
      </p>
      <p className="note">The missing-goat position in the 3D farm is a virtual representation, not a detected location.</p>
    </div>
  );
}

export function AlertBadge({ alert }: { alert: Alert }) {
  const tone = alert.resolved ? "grey" : alert.severity === "critical" ? "red" : alert.severity === "warning" ? "amber" : "grey";
  return <Badge tone={tone}>{alert.resolved ? "RESOLVED" : alert.severity.toUpperCase()}</Badge>;
}
