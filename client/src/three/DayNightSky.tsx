import { useEffect, useMemo, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { Cloud, Clouds } from "@react-three/drei";
import * as THREE from "three";

/** Lightweight procedural starfield (drei Stars blanked the canvas in this env). */
function StarField({ count = 2500 }: { count?: number }) {
  const geometry = useMemo(() => {
    const positions = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      // Sphere shell around the farm.
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos(Math.random() * 0.9); // upper hemisphere mostly
      const r = 85 + Math.random() * 25;
      positions[i * 3] = r * Math.sin(phi) * Math.cos(theta);
      positions[i * 3 + 1] = Math.abs(r * Math.cos(phi)) + 4;
      positions[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    return geo;
  }, [count]);
  const ref = useRef<THREE.Points>(null);
  useFrame(({ clock }) => {
    if (ref.current) ref.current.rotation.y = clock.elapsedTime * 0.004;
  });
  return (
    <points ref={ref} geometry={geometry}>
      <pointsMaterial color="#dfe8ff" size={0.55} sizeAttenuation transparent opacity={0.9} />
    </points>
  );
}

export type Weather = "clear" | "cloudy" | "rain" | "storm";

/** Fraction of day 0..1 from a time-of-day, with sun geometry from KL hours.
 *  The `now` Date is the KL-shifted instant (UTC+8): its UTC accessors read
 *  Kuala Lumpur wall-clock fields. Weather is injected from the live feed,
 *  not derived here. */
export function computeSkyState(now: Date, liveWeather?: Weather): {
  dayFraction: number;
  sunElevation: number; // radians, can be negative at night
  azimuth: number;
  isNight: boolean;
  nightFactor: number; // 0 day → 1 night, smooth for lamp fade
  weather: Weather;
} {
  // KL-shifted instants must be read via UTC accessors.
  const hours = now.getUTCHours() + now.getUTCMinutes() / 60 + now.getUTCSeconds() / 3600;
  // Solar noon ~13:00 local (rough), sunrise 6:30, sunset 19:30.
  const dayFraction = hours / 24;
  const sunAngle = ((hours - 6.5) / 13) * Math.PI; // 0 at sunrise, PI at sunset
  const sunElevation = Math.sin(sunAngle) * (Math.PI / 2.2) * (hours > 6.5 && hours < 19.5 ? 1 : -Math.min(1, Math.abs(Math.sin(((hours - 19.5) / 4.5) * Math.PI))) );
  const isNight = hours < 6.5 || hours >= 19.5;
  // Smooth dusk/dawn ramp between 18:30–20:00 and 5:30–7:00.
  const nightFactor =
    hours >= 20 || hours < 5 ? 1 :
    hours >= 18.5 ? Math.min(1, (hours - 18.5) / 1.5) :
    hours < 7 ? Math.max(0, 1 - (hours - 5) / 2) : 0;
  const azimuth = ((hours - 6.5) / 13) * Math.PI;

  const weather: Weather = liveWeather ?? "clear";

  return { dayFraction, sunElevation, azimuth, isNight, nightFactor, weather };
}

/** Label for HUD. */
export function skyStateLabel(now: Date, liveWeather?: Weather): { time: string; period: string; weather: string } {
  const { isNight, weather } = computeSkyState(now, liveWeather);
  const h = now.getUTCHours(), m = now.getUTCMinutes();
  const ampm = h >= 12 ? "PM" : "AM";
  const h12 = h % 12 === 0 ? 12 : h % 12;
  const time = `${String(h12).padStart(2, "0")}:${String(m).padStart(2, "0")} ${ampm}`;
  const period = h < 6.5 ? "Night" : h < 8 ? "Dawn" : h < 12 ? "Morning"
    : h < 14 ? "Midday" : h < 17.5 ? "Afternoon" : h < 19.5 ? "Dusk" : "Night";
  const weatherLabel = { clear: "Clear", cloudy: "Cloudy", rain: "Rain", storm: "Storm" }[weather];
  return { time, period, weather: weatherLabel };
}

/**
 * Sun/moon lighting + sky + stars, all interpolated smoothly by animating
 * toward the target state every frame (so clock ticks animate, not snap).
 */
export function DayNightSky({ now, weather }: { now: Date; weather: Weather }) {
  const ambient = useRef<THREE.AmbientLight>(null);
  const sun = useRef<THREE.DirectionalLight>(null);
  const hemi = useRef<THREE.HemisphereLight>(null);
  const sunPos = useRef(new THREE.Vector3(18, 22, 10));
  const targetSunPos = useRef(new THREE.Vector3(18, 22, 10));
  const { scene } = useThree();

  const { sunElevation, azimuth, isNight } = computeSkyState(now);
  const R = 60;
  // Sun orbits: x/z from the day arc, y follows elevation (negative below horizon at night).
  targetSunPos.current.set(
    Math.cos(azimuth) * R,
    Math.sin(sunElevation) * R,
    Math.sin(azimuth) * R
  );

  // Infinity green horizon: the scene background and fog are pasture green so
  // the ground plane meets the sky in green — never a white void. At night
  // it deepens; rain/storm shifts darker and mistier.
  useEffect(() => {
    const bg = isNight ? "#0e2415" : weather === "storm" ? "#3d6b45" : weather === "rain" ? "#4a7a52" : "#66a06a";
    scene.background = new THREE.Color(bg);
    scene.fog = new THREE.Fog(bg, isNight ? 40 : 70, isNight ? 110 : 260);
    return () => { scene.background = null; scene.fog = null; };
  }, [scene, isNight, weather]);

  const targetSunIntensity = isNight ? 0.14 : weather === "storm" ? 0.35 : weather === "rain" ? 0.5 : weather === "cloudy" ? 0.8 : 1.35;
  const targetAmbient = isNight ? 0.5 : weather === "storm" ? 0.35 : weather === "rain" ? 0.4 : weather === "cloudy" ? 0.55 : 0.6;
  const targetHemi = isNight ? 0.42 : 0.5;

  useFrame((_, delta) => {
    const lerp = (cur: number, target: number, dt: number) => cur + (target - cur) * Math.min(1, dt * 2.5);
    if (sun.current) {
      sun.current.intensity = lerp(sun.current.intensity, targetSunIntensity, delta);
      sun.current.position.lerp(targetSunPos.current, Math.min(1, delta * 1.5));
    }
    if (ambient.current) ambient.current.intensity = lerp(ambient.current.intensity, targetAmbient, delta);
    if (hemi.current) hemi.current.intensity = lerp(hemi.current.intensity, targetHemi, delta);
    sunPos.current.lerp(targetSunPos.current, Math.min(1, delta * 1.5));
  });

  return (
    <>
      {/* No atmospheric Sky mesh: the solid green scene background + fog IS
          the horizon, so no white band can appear above the ground. Stars +
          moon still show at night. */}
      {isNight && (
        <>
          <StarField />
          <mesh position={[20, 30, -25]}>
            <sphereGeometry args={[2.4, 16, 14]} />
            <meshBasicMaterial color="#e8ecf4" />
          </mesh>
        </>
      )}
      <ambientLight ref={ambient} intensity={0.6} />
      <hemisphereLight ref={hemi} args={["#9fd6a8", "#4a7a45", 0.55]} />
      <directionalLight ref={sun} position={[18, 22, 10]} intensity={1.3} castShadow
        shadow-mapSize={[2048, 2048]}
        shadow-camera-left={-30} shadow-camera-right={30}
        shadow-camera-top={30} shadow-camera-bottom={-30} />
    </>
  );
}

/** Weather particles: simple falling rain streaks when raining/storming. */
export function WeatherEffects({ weather }: { weather: Weather }) {
  const ref = useRef<THREE.Points>(null);
  const active = weather === "rain" || weather === "storm";
  const count = weather === "storm" ? 1400 : 800;

  const geometry = useMemo(() => {
    if (!active) return null;
    const positions = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      positions[i * 3] = (Math.random() - 0.5) * 44;
      positions[i * 3 + 1] = Math.random() * 18;
      positions[i * 3 + 2] = (Math.random() - 0.5) * 34;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    return geo;
  }, [active, count]);

  // Fade particles in/out smoothly instead of popping when weather changes.
  const fadeRef = useRef(0);
  useFrame((_, delta) => {
    if (!ref.current || !geometry) return;
    const target = weather === "storm" ? 0.65 : 0.45;
    fadeRef.current += (target - fadeRef.current) * Math.min(1, delta * 1.5);
    (ref.current.material as THREE.PointsMaterial).opacity = fadeRef.current;
    const pos = geometry.attributes.position as THREE.BufferAttribute;
    const speed = weather === "storm" ? 16 : 10;
    for (let i = 0; i < count; i++) {
      let y = pos.getY(i) - speed * delta;
      if (y < 0) y = 18;
      pos.setY(i, y);
    }
    pos.needsUpdate = true;
    if (weather === "storm") {
      ref.current.position.x = Math.sin(performance.now() / 90) * 0.4; // storm sway
    }
  });

  if (!active || !geometry) return null;
  return (
    <points ref={ref} geometry={geometry}>
      <pointsMaterial color="#9db8d8" size={0.09} transparent opacity={0.6} sizeAttenuation />
    </points>
  );
}

/** Decorative cloud layer; fewer/darker when raining. */
export function DriftingClouds({ weather }: { weather: Weather }) {
  if (weather === "clear") {
    return (
      <Clouds limit={400} material={THREE.MeshLambertMaterial}>
        <Cloud seed={5} position={[-14, 9, -10]} bounds={[5, 1.4, 3]} volume={2.6} color="#ffffff" opacity={0.5} speed={0.12} growth={0.4} fade={120} segments={20} />
        <Cloud seed={13} position={[10, 11, -14]} bounds={[5, 1.4, 3]} volume={3.0} color="#ffffff" opacity={0.5} speed={0.12} growth={0.4} fade={120} segments={20} />
        <Cloud seed={21} position={[4, 10.5, -18]} bounds={[5, 1.4, 3]} volume={3.4} color="#f4f6f8" opacity={0.45} speed={0.1} growth={0.4} fade={120} segments={20} />
      </Clouds>
    );
  }
  if (weather === "cloudy") {
    return (
      <Clouds limit={600} material={THREE.MeshLambertMaterial}>
        {[[-14, 11, -10], [6, 12, -14], [16, 11, 4], [-8, 13, 10], [0, 11.5, -18], [-18, 11.5, 2], [10, 13, 12]].map(([x, y, z], i) => (
          <Cloud key={i} seed={i * 37 + 5} position={[x, y, z]} bounds={[6, 1.6, 4]} volume={3.4} color="#dfe4ea" opacity={0.65} speed={0.15} growth={0.5} fade={120} segments={24} />
        ))}
      </Clouds>
    );
  }
  // rain / storm: high overcast layer (y≈13) so clouds never crowd the scene
  return (
    <Clouds limit={800} material={THREE.MeshLambertMaterial}>
      {[[-12, 13.5, -12], [4, 12.5, -16], [14, 13, 2], [-6, 14, 10], [0, 13, -20], [-16, 12.5, 0], [10, 14, 12], [-4, 13.5, 16]].map(([x, y, z], i) => (
        <Cloud key={i} seed={i * 53 + 9} position={[x, y, z]} bounds={[7, 1.6, 5]} volume={4.2} color={weather === "storm" ? "#8d97a3" : "#a8b2bd"} opacity={0.75} speed={0.2} growth={0.6} fade={140} segments={26} />
      ))}
    </Clouds>
  );
}
