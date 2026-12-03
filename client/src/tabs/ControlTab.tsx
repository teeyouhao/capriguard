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

  return (
    <div className="panel control-page-panel">
      <h1 className="page-title">Goat Control Center</h1>
      <p className="control-page-sub">
        Manage herd registry, 150-day gestation tracking, 1-week pre-kidding AI forecasts, and clinical overrides.
      </p>

      <GoatControlCenter
        goats={goats}
        onUpdated={() => {
          setLocalRefresh((k) => k + 1);
          onDone();
        }}
      />

      {pregnantGoats.length > 0 && (
        <section className="viz-card" style={{ marginTop: 16 }} aria-label="Active pregnant goats">
          <div className="viz-card-head">
            <h3>Active Maternity Watch ({pregnantGoats.length})</h3>
            <span className="viz-tag ok">150-Day Term</span>
          </div>
          <div className="maternity-list">
            {pregnantGoats.map((g) => {
              const days = g.days_pregnant ?? 0;
              const rem = Math.max(0, 150 - days);
              return (
                <div key={g.goat_id} className="maternity-row">
                  <GoatBreedBadge breed={g.breed} size={26} />
                  <div>
                    <strong>{g.goat_id} — {g.name}</strong>
                    <div className="sub">{g.breed} · {g.tag_id}</div>
                  </div>
                  <div className="maternity-progress">
                    <span className={`preg-chip ${rem <= 7 ? "urgent" : ""}`}>
                      Day {days}/150 · {rem <= 7 ? `1-WEEK ALERT (${rem}d left)` : `${rem}d left`}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
}
