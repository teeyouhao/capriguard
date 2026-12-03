import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Canvas } from "@react-three/fiber";
import * as THREE from "three";
import { apiGet, type FarmSummary, type Goat, type SupervisorAnswer } from "../api";
import { GoatPanel, statusColor } from "../components/ui";
import SupervisorChat from "../components/SupervisorChat";
import { HardwareDemoPanel } from "../components/HardwareDemoPanel";
import { TutorialOverlay } from "../components/TutorialOverlay";
import { SceneErrorBoundary } from "../components/SceneErrorBoundary";
import { computeSkyState, DayNightSky, WeatherEffects, DriftingClouds, type Weather } from "../three/DayNightSky";
import { NightLights } from "../three/NightLights";
import { FarmEnvironment } from "../three/FarmEnvironment";
import { GoatModel, zoneLayout, liveGoatPositions, goatFacing } from "../three/GoatModel";
import { FarmStatusZones } from "../three/FarmStatusZones";
import { getGoatZone } from "../three/zones";
import { OwnerModel } from "../three/OwnerModel";
import { FarmCameraController, HighlightRing, initialCameraState, type FarmCameraState } from "../three/CameraRig";
import { GoatHealthFlag, conditionLabel, computeFlags } from "../three/GoatHealthFlag";
import { playGoatSound, moodForGoat } from "../three/goatSounds";
import { useAvailableModels } from "../three/models";
import { AnimatedNumber } from "../motion/components";
import type { SupervisorAnimationState, Gesture } from "../three/supervisorAnimation";

const COLORS = { green: "#35c46f", amber: "#e9a13b", red: "#e5534b", grey: "#7d8694" };

/**
 * Kuala Lumpur wall time as a Date whose LOCAL fields (getHours etc.) read
 * in UTC+8: shift by the fixed +8 offset and force UTC zone accessors, so
 * the host machine's timezone never leaks into the farm clock.
 */
function klNow(): Date {
  return new Date(Date.now() + 8 * 3600 * 1000);
}

/** KL clock label uses UTC accessors on the shifted instant. */
function klClockLabel(d: Date): string {
  const h = d.getUTCHours(), m = d.getUTCMinutes();
  const ampm = h >= 12 ? "PM" : "AM";
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${String(h12).padStart(2, "0")}:${String(m).padStart(2, "0")} ${ampm}`;
}

/** Static supervisor world position (matches OwnerModel patrol centre). */
/** Live supervisor world position, updated every frame by OwnerModel. */
const supervisorPosRef: React.MutableRefObject<[number, number, number]> = { current: [0, 0, 4] };

function Scene({ goats, selectedId, onSelectGoat, onOpenSupervisor, now, weather,
  supervisorState, supervisorGesture, highlightedGoats, reducedMotion, zoneIndexOf }: {
  goats: Goat[];
  selectedId: string | null;
  onSelectGoat: (id: string) => void;
  onOpenSupervisor: () => void;
  now: Date;
  weather: Weather;
  supervisorState: SupervisorAnimationState;
  supervisorGesture: Gesture;
  highlightedGoats: Set<string>;
  reducedMotion: boolean;
  zoneIndexOf: Map<string, number>;
}) {
  const flags = useMemo(() => computeFlags(goats), [goats]);
  const layoutFor = useCallback((g: Goat) => zoneLayout(g, zoneIndexOf.get(g.goat_id) ?? 0), [zoneIndexOf]);
  const penCounts = useMemo(() => {
    const c: Record<string, number> = { healthy: 0, sick: 0, critical: 0 };
    for (const g of goats) {
      const z = getGoatZone(g);
      if (z in c) c[z] += 1;
    }
    return c;
  }, [goats]);

  return (
    <>
      <DayNightSky now={now} weather={weather} />
      <NightLights nightFactor={computeSkyState(now).nightFactor} />
      <WeatherEffects weather={weather} />
      <DriftingClouds weather={weather} />

      <FarmEnvironment />
      <FarmStatusZones counts={penCounts} />

      {goats.map((g) => {
        const layout = layoutFor(g);
        const highlighted = highlightedGoats.has(g.goat_id);
        return (
          <group key={g.goat_id}>
            <GoatModel goat={g} index={goats.indexOf(g)}
              selected={selectedId === g.goat_id || highlighted}
              onClick={() => onSelectGoat(g.goat_id)}
              layout={layout} />
            {/* Temporary emphasis ring for chat-mentioned goats */}
            <HighlightRing position={layout.position} active={highlighted} />
          </group>
        );
      })}

      {/* Permanent health flags: sick=amber, critical=red (clickable) */}
      {flags.map((f) => {
        const goat = goats.find((g) => g.goat_id === f.goatId);
        if (!goat) return null;
        const layout = layoutFor(goat);
        const pos: [number, number, number] = [layout.position[0], 2.1, layout.position[2]];
        return (
          <GoatHealthFlag
            key={f.goatId}
            goatId={f.goatId}
            status={f.status}
            condition={f.condition}
            confidence={null}
            position={pos}
            highlighted={highlightedGoats.has(f.goatId)}
            onClick={() => onSelectGoat(f.goatId)}
          />
        );
      })}

      <OwnerModel
        onClick={onOpenSupervisor}
        state={supervisorState}
        gesture={supervisorGesture}
        reducedMotion={reducedMotion}
        positionRef={supervisorPosRef}
      />
    </>
  );
}

export default function FarmTab({ summary, refreshKey, onOpenInsights }: {
  summary: FarmSummary | null;
  refreshKey: number;
  onOpenInsights: () => void;
}) {
  const [goats, setGoats] = useState<Goat[]>([]);
  const [state, setState] = useState<"loading" | "ready" | "error">("loading");
  const [selected, setSelected] = useState<string | null>(null);
  const [chatOpen, setChatOpen] = useState(false);
  const zoneIndexOf = useMemo(() => {
    const counters: Record<string, number> = { healthy: 0, sick: 0, critical: 0 };
    const map = new Map<string, number>();
    for (const g of goats) {
      const z = getGoatZone(g);
      map.set(g.goat_id, counters[z] ?? 0);
      counters[z] = (counters[z] ?? 0) + 1;
    }
    return map;
  }, [goats]);
  const [now, setNow] = useState(() => klNow());
  const [liveWeather, setLiveWeather] = useState<{ weather: Weather; label: string; temperature_c: number | null }>({
    weather: "clear",
    label: "Live · Loading",
    temperature_c: null,
  });
  const [weatherOverride, setWeatherOverride] = useState<Weather | null>(null);
  const [muted, setMuted] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const [tutorialOpen, setTutorialOpen] = useState(
    // First visit on this browser: auto-play the tutorial once.
    () => localStorage.getItem("capriguard-tutorial-seen") !== "1"
  );
  const [supervisorState, setSupervisorAnimationState] = useState<SupervisorAnimationState>("walking");
  const [supervisorGesture, setSupervisorGesture] = useState<Gesture>("TalkNeutral");
  const [highlightedGoats, setHighlightedGoats] = useState<Set<string>>(new Set());
  // Camera architecture: persistent base view + temporary focus modes.
  // God View is the default base; temporary views never modify the base.
  const [cameraState, setCameraState] = useState<FarmCameraState>(initialCameraState);
  // Keep the derived mode OBJECT-STABLE: activeCameraMode returns a fresh
  // object each call, so memoizing on cameraState identity isn't enough —
  // the per-second clock re-render would hand the controller a brand-new
  // mode object every tick, restarting its fly-to effect and fighting the
  // user's free zoom. Compare by value instead.
  const cameraGoal = useMemo(() => {
    const v = cameraState.temporaryView;
    if (v?.type === "goatFocus") {
      return { type: v.type, goatId: v.goatId, position: v.position, facing: v.facing } as const;
    }
    if (v?.type === "supervisorConversation") {
      return { type: v.type, supervisorPosition: v.supervisorPosition } as const;
    }
    return { type: cameraState.baseView } as const;
  }, [cameraState.baseView, cameraState.temporaryView]);
  const godViewActive = cameraState.baseView === "godView";
  const controlsRef = useRef<any>(null);
  const speechPulseRef = useRef(0);

  const reducedMotion =
    typeof window !== "undefined" &&
    window.matchMedia?.("(prefers-reduced-motion: reduce)").matches === true;

  useEffect(() => {
    apiGet<{ goats: Goat[] }>("/goats")
      .then((d) => { setGoats(d.goats); setState("ready"); })
      .catch(() => setState("error"));
  }, [refreshKey]);

  useEffect(() => {
    // Farm clock runs on Kuala Lumpur wall time (UTC+8, no DST): server
    // returns the offset-corrected instant so the host's zone never leaks in.
    const tick = setInterval(() => setNow(klNow()), 1000);
    return () => clearInterval(tick);
  }, []);

  useEffect(() => {
    // Live Kedah weather (Open-Meteo, cached 10 min server-side) drives the
    // sky; no manual override. Re-fetch every 5 minutes.
    let alive = true;
    const load = () =>
      apiGet<{ weather: { weather: Weather; label: string; temperature_c: number; source: string } }>("/weather")
        .then((d) => {
          if (alive) setLiveWeather({
            weather: d.weather.weather,
            label: d.weather.source === "fallback" ? "Live unavailable" : `Kedah · ${d.weather.label}${d.weather.temperature_c != null ? ` ${Math.round(d.weather.temperature_c)}°C` : ""}`,
            temperature_c: d.weather.temperature_c,
          });
        })
        .catch(() => {});
    load();
    const iv = setInterval(load, 5 * 60 * 1000);
    return () => { alive = false; clearInterval(iv); };
  }, []);

  const weather = liveWeather.weather;

  const selectedGoat = useMemo(
    () => goats.find((g) => g.goat_id === selected) ?? null,
    [goats, selected]
  );

  function handleSelectGoat(id: string) {
    // Temporary goat focus — base view (godView) is untouched, so closing
    // the details returns to God View automatically.
    setSelected(id);
    const goat = goats.find((g) => g.goat_id === id);
    if (goat && !muted) playGoatSound(moodForGoat(goat));
    if (goat) {
      // Fly to the goat's LIVE position (it wanders); fall back to the
      // stable layout spot if it hasn't moved yet.
      const live = liveGoatPositions.get(id);
      const fallback = zoneLayout(goat, zoneIndexOf.get(id) ?? 0).position;
      const position: [number, number, number] = live
        ? [live.x, fallback[1], live.z]
        : fallback;
      // Frame the face: use the goat's live facing so the camera parks
      // in front of the head (the goat stands static while selected).
      const facing = goatFacing(id, zoneLayout(goat, 0).rotationY);
      setCameraState((s) => ({
        ...s,
        temporaryView: { type: "goatFocus", goatId: id, position, facing },
      }));
    }
  }

  function handleOpenChat() {
    setSelected(null); // leave goat focus
    setChatOpen(true);
    setSupervisorAnimationState("conversationIdle");
    setCameraState((s) => ({
      ...s,
      temporaryView: { type: "supervisorConversation", supervisorPosition: [...supervisorPosRef.current] as [number, number, number] },
    }));
  }

  function handleCloseChat() {
    setChatOpen(false);
    setHighlightedGoats(new Set());
    setSupervisorAnimationState("walking");
    // Clearing the temporary view returns the camera to the base view
    // (God View by default) without touching overview.
    setCameraState((s) => ({ ...s, temporaryView: null }));
  }

  // ---- God View toggle: switches the persistent base view ----
  function toggleGodView() {
    setSelected(null);
    setCameraState((s) => ({
      baseView: s.baseView === "godView" ? "overview" : "godView",
      temporaryView: null,
    }));
  }

  /** Clicking an affected goat inside the chat: goat click priority wins; chat stays open. */
  function handleChatGoatOpen(goatId: string) {
    handleSelectGoat(goatId);
  }

  function handleSupervisorAnswer(a: SupervisorAnswer) {
    setHighlightedGoats(new Set(a.relatedGoatIds ?? []));
  }

  function handleSupervisorAnimationState(s: SupervisorAnimationState) {
    setSupervisorAnimationState(s);
    if (s === "conversationIdle" || s === "walking") setSupervisorGesture("TalkNeutral");
  }

  if (state === "loading") return <div className="panel"><p className="loading">Loading farm…</p></div>;
  if (state === "error") return <div className="panel"><p className="error">Could not load the farm. Is the API running on port 4000?</p></div>;

  const klHours = now.getUTCHours() + now.getUTCMinutes() / 60;
  const clockLabel = klClockLabel(now);
  const periodLabel = klHours < 6 ? "Night" : klHours < 8 ? "Dawn" : klHours < 12 ? "Morning"
    : klHours < 14 ? "Midday" : klHours < 17.5 ? "Afternoon" : klHours < 19.5 ? "Dusk" : "Night";
  const weatherLabel = liveWeather.label;

  return (
    <div className="panel canvas-panel">
      {/* Compact KPI cluster */}
      <div style={{ position: "absolute", top: 12, left: 14, zIndex: 10, display: "flex", gap: 10, alignItems: "flex-start", flexWrap: "wrap" }}>
        <div className="kpi-cluster" role="group" aria-label="Herd status">
          <button className="kpi ok" onClick={onOpenInsights} title="Present goats">
            <AnimatedNumber value={summary?.presence.present ?? 0} flash="var(--success)" /><span className="l">Present</span>
          </button>
          <button className="kpi warn" onClick={onOpenInsights} title="Overdue goats">
            <AnimatedNumber value={summary?.presence.overdue ?? 0} flash="var(--warning)" /><span className="l">Overdue</span>
          </button>
          <button className="kpi danger" onClick={onOpenInsights} title="Missing goats">
            <AnimatedNumber value={summary?.presence.missing ?? 0} flash="var(--critical)" /><span className="l">Missing</span>
          </button>
          <button className="kpi" onClick={onOpenInsights} title="Open alerts">
            <AnimatedNumber value={summary?.open_alerts ?? 0} flash="var(--critical)" /><span className="l">Alerts</span>
          </button>
        </div>
        <button
          className={`icon-btn ${godViewActive ? "active" : ""}`}
          onClick={toggleGodView}
          aria-label={godViewActive ? "Exit God View" : "Enter God View"}
          aria-pressed={godViewActive}
          title={godViewActive ? "Exit God View" : "God View (top-down)"}
          style={{ width: 40, height: 40, fontSize: 17, alignSelf: "center" }}
        ><span className="material-symbols-rounded" aria-hidden="true">map</span></button>
        <button className="fab" onClick={handleOpenChat} aria-label="Talk to the farm supervisor" title="Talk to Supervisor"><span className="material-symbols-rounded" aria-hidden="true">forum</span></button>
      </div>

      {godViewActive && (
        <div className="god-legend" role="note" aria-label="Zone legend">
          <strong>Zone legend</strong>
          <div><span className="legend-dot" style={{ background: "var(--success)" }} /> Pastures A/B/C/D (Healthy) · {goats.filter((g) => getGoatZone(g) === "healthy").length}</div>
          <div><span className="legend-dot" style={{ background: "var(--warning)" }} /> Fever Ward · {goats.filter((g) => getGoatZone(g) === "sick").length}</div>
          <div><span className="legend-dot" style={{ background: "var(--critical)" }} /> Critical ICU · {goats.filter((g) => getGoatZone(g) === "critical").length}</div>
          <div><span className="legend-dot" style={{ background: "var(--text-secondary)" }} /> Outside · {goats.filter((g) => getGoatZone(g) === "outside").length}</div>
        </div>
      )}

      {/* Compact clock + weather widget */}
      <div style={{ position: "absolute", top: 12, right: 14, zIndex: 10, display: "flex", gap: 8, alignItems: "flex-start", flexDirection: "column" }}>
        <div className="clock-widget" role="status" aria-label={`Time ${clockLabel}, ${periodLabel}, ${weatherLabel}`}>
          <div>
            <div className="time">{clockLabel}</div>
            <div className="period">{periodLabel} · {weatherLabel}</div>
          </div>
          <div className="divider" />
          <button
            className={`icon-btn ${muted ? "" : "active"}`}
            onClick={() => setMuted((m) => !m)}
            aria-label={muted ? "Unmute goat sounds" : "Mute goat sounds"}
            title={muted ? "Sound off" : "Sound on"}
          ><span className="material-symbols-rounded" aria-hidden="true">{muted ? "volume_off" : "volume_up"}</span></button>
          {/* Tutorial launcher (weather itself is live + read-only in the label). */}
          <button
            className="icon-btn active"
            onClick={() => setTutorialOpen(true)}
            aria-label="Play the how-to-use tutorial"
            title="How to use CapriGuard — play tutorial"
          ><span className="material-symbols-rounded" aria-hidden="true">school</span></button>
        </div>
        <div className="help-anchor">
          <button className="icon-btn" onClick={() => setHelpOpen((o) => !o)} aria-expanded={helpOpen} aria-label="Farm controls help" title="Help"><span className="material-symbols-rounded" aria-hidden="true">help</span></button>
          {helpOpen && (
            <div className="help-popover" role="dialog" aria-label="Farm controls help">
              <h4>Farm controls</h4>
              <ul>
                <li>Click a goat to fly to it and hear its call</li>
                <li>Drag to orbit · scroll to zoom</li>
                <li>Click the farm owner to chat — he talks and gestures</li>
                <li>Sick goats carry amber flags; critical goats red ones — click a flag for details</li>
                <li>Lamps switch on automatically at dusk</li>
                <li>The missing goat outside the fence is only a virtual representation, not a detected location</li>
              </ul>
            </div>
          )}
        </div>
      </div>

      <Canvas
        camera={{ position: [12, 13, 20], fov: 48 }}
        shadows
        gl={{ toneMapping: THREE.ACESFilmicToneMapping, toneMappingExposure: 1.15 }}
      >
        <SceneErrorBoundary>
          <Suspense fallback={null}>
            <Scene
              goats={goats}
              selectedId={selected}
              onSelectGoat={handleSelectGoat}
              onOpenSupervisor={handleOpenChat}
              now={now}
              weather={weatherOverride ?? weather}
              supervisorState={supervisorState}
              supervisorGesture={supervisorGesture}
              highlightedGoats={highlightedGoats}
              reducedMotion={reducedMotion}
              zoneIndexOf={zoneIndexOf}
            />
          </Suspense>
          <FarmCameraController mode={cameraGoal} controls={controlsRef} />
        </SceneErrorBoundary>
      </Canvas>

      {selected && <GoatPanel goatId={selected} onClose={() => { setSelected(null); setCameraState((s) => ({ ...s, temporaryView: null })); }} />}
      <HardwareDemoPanel
        goats={goats}
        weather={weatherOverride ?? weather}
        onWeatherOverride={setWeatherOverride}
        onScanTriggered={(id) => {
          setHighlightedGoats(new Set([id]));
          handleSelectGoat(id);
        }}
      />
      {chatOpen && (
        <SupervisorChat
          onClose={handleCloseChat}
          onAnswer={handleSupervisorAnswer}
          onStateChange={handleSupervisorAnimationState}
          onOpenGoat={handleChatGoatOpen}
          speechPulseRef={speechPulseRef}
          reducedMotion={reducedMotion}
        />
      )}
      {tutorialOpen && (
        <TutorialOverlay onClose={() => {
          setTutorialOpen(false);
          localStorage.setItem("capriguard-tutorial-seen", "1");
        }} />
      )}
    </div>
  );
}
