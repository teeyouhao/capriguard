import type { Weather } from "../three/DayNightSky";
import { skyStateLabel } from "../three/DayNightSky";

/** Live clock HUD synced to the browser clock: time, period, weather selector, sound toggle. */
export function ClockHud({ now, weather, onWeatherChange, muted, onToggleMute }: {
  now: Date;
  weather: Weather;
  onWeatherChange: (w: Weather | null) => void;
  muted: boolean;
  onToggleMute: () => void;
}) {
  const label = skyStateLabel(now);
  const weatherLabel = weather.charAt(0).toUpperCase() + weather.slice(1);
  return (
    <div style={{ position: "absolute", top: 12, right: 14, zIndex: 10, display: "flex", flexDirection: "column", gap: 8, alignItems: "flex-end" }}>
      <div className="summary-tile" style={{ minWidth: 180 }}>
        <div className="n" style={{ fontSize: 20 }}>{label.time}</div>
        <div className="l">{label.period} · {weatherLabel}</div>
      </div>
      <div style={{ display: "flex", gap: 6 }}>
        <button className="act" onClick={onToggleMute} title="Toggle goat sounds">{muted ? "🔇 Sound off" : "🔊 Sound on"}</button>
        <select
          value={weather}
          onChange={(e) => onWeatherChange((e.target.value || null) as never)}
          style={{ background: "var(--panel-2)", color: "var(--text)", border: "1px solid #2c3542", borderRadius: 8, padding: "6px 8px", fontSize: 13 }}
          title="Weather follows the day clock automatically; pick one to override"
        >
          <option value="clear">Clear</option>
          <option value="cloudy">Cloudy</option>
          <option value="rain">Rain</option>
          <option value="storm">Storm</option>
        </select>
      </div>
    </div>
  );
}
