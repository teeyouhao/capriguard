// Built with ILMUcode — Executive Goat Control & Maternity Watch Tab
import { useEffect, useState } from "react";
import { apiGet, type Goat } from "../api";
import { GoatControlCenter } from "../components/GoatControlCenter";
import { GoatBreedBadge } from "../components/GoatBreedBadge";

export default function ControlTab({
  refreshKey,
  onDone,
}: {
  refreshKey: number;
  onDone: () => void;
}) {
  const [goats, setGoats] = useState<Goat[]>([]);
  const [localRefresh, setLocalRefresh] = useState(0);

  useEffect(() => {
    apiGet<{ goats: Goat[] }>("/goats")
      .then((d) => setGoats(d.goats))
      .catch(() => {});
  }, [refreshKey, localRefresh]);

  const pregnantGoats = goats.filter((g) => g.pregnant);
  const urgentCount = pregnantGoats.filter((g) => 150 - (g.days_pregnant ?? 0) <= 7).length;

  return (
    <div className="panel control-page-panel">
      <div className="control-hero-bar">
        <div>
          <span className="control-eyebrow">HERD OPERATIONS · BUILT WITH ILMUCODE</span>
          <h1 className="page-title" style={{ margin: "2px 0 4px" }}>Goat Control Center</h1>
          <p className="control-page-sub" style={{ margin: 0 }}>
            150-day gestation AI forecasts, 1-week pre-kidding alerts, herd registry, and clinical overrides.
          </p>
        </div>
        <div className="control-mini-kpis">
          <div className="control-kpi-pill">
            <strong>{goats.length}</strong>
            <span>Total Herd</span>
          </div>
          <div className="control-kpi-pill pink">
            <strong>{pregnantGoats.length}</strong>
            <span>Pregnant</span>
          </div>
          <div className="control-kpi-pill urgent">
            <strong>{urgentCount}</strong>
            <span>1-Wk Watch</span>
          </div>
        </div>
      </div>

      <div className="control-layout-grid">
        <GoatControlCenter
          goats={goats}
          onUpdated={() => {
            setLocalRefresh((k) => k + 1);
            onDone();
          }}
        />

        <section className="viz-card maternity-side-card" aria-label="Active pregnant goats">
          <div className="viz-card-head">
            <h3>Active Maternity Watch</h3>
            <span className="viz-tag ok">150-Day Term</span>
          </div>
          {pregnantGoats.length === 0 ? (
            <p className="empty">No goats currently marked pregnant.</p>
          ) : (
            <div className="maternity-list">
              {pregnantGoats.map((g) => {
                const days = g.days_pregnant ?? 0;
                const rem = Math.max(0, 150 - days);
                const pct = Math.min(100, Math.round((days / 150) * 100));
                const urgent = rem <= 7;
                return (
                  <div key={g.goat_id} className={`maternity-row ${urgent ? "urgent" : ""}`}>
                    <div className="maternity-row-top">
                      <GoatBreedBadge breed={g.breed} size={28} />
                      <div style={{ minWidth: 0 }}>
                        <strong>{g.goat_id} — {g.name}</strong>
                        <div className="sub">{g.breed} · {g.tag_id}</div>
                      </div>
                      <span className={`preg-chip ${urgent ? "urgent" : ""}`} style={{ marginLeft: "auto" }}>
                        {urgent ? `1-WK ALERT (${rem}d)` : `${rem}d left`}
                      </span>
                    </div>
                    <div className="maternity-bar-track">
                      <div
                        className={`maternity-bar-fill ${urgent ? "urgent" : ""}`}
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                    <div className="maternity-row-foot">
                      <span>Day {days} / 150</span>
                      <span>{pct}% term</span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
