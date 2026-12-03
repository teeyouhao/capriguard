import { useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { Text } from "@react-three/drei";
import { TiltBillboard } from "./TiltBillboard";
import * as THREE from "three";
import { statusColor } from "../components/ui";
import { getGoatZone, getStableZonePosition, healthyZonePosition, penRoomForGoat, penBounds } from "./zones";

const COLORS = { green: "#10b981", amber: "#f59e0b", red: "#ef4444", grey: "#7d8694" };

/** Deterministic PRNG so layout is stable across reloads. */
export function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/* ---------- Breed morphology specifications (from the reference twin) ---------- */
export interface BreedSpec {
  id: string;
  name: string;
  heightScale: number;
  widthScale: number;
  legLengthScale: number;
  earLength: number;
  earDroopAngle: number;
  romanNoseArch: number;
  hornLength: number;
  hornCurve: number;
  hasBeard: boolean;
  primary: string;
  secondary: string;
  accent: string;
  hornColor: string;
}

const BREED_SPECS: Record<string, BreedSpec> = {
  JAMNAPARI: {
    id: "JAMNAPARI", name: "Jamnapari Purebred",
    heightScale: 1.16, widthScale: 0.94, legLengthScale: 1.18,
    earLength: 0.56, earDroopAngle: 0.18, romanNoseArch: 1.35,
    hornLength: 0.28, hornCurve: -0.35, hasBeard: false,
    primary: "#F5F2EB", secondary: "#6E3B1E", accent: "#D8C7B4", hornColor: "#D6C7B2",
  },
  BLACKBERRY: {
    id: "BLACKBERRY", name: "Blackberry Purebred",
    heightScale: 1.02, widthScale: 1.15, legLengthScale: 0.96,
    earLength: 0.34, earDroopAngle: 0.45, romanNoseArch: 0.85,
    hornLength: 0.42, hornCurve: -0.55, hasBeard: true,
    primary: "#1C1817", secondary: "#4E221D", accent: "#C68B59", hornColor: "#2B2523",
  },
  JAMNAPARI_MIX: {
    id: "JAMNAPARI_MIX", name: "Jamnapari Crossbreed",
    heightScale: 1.09, widthScale: 1.05, legLengthScale: 1.06,
    earLength: 0.46, earDroopAngle: 0.28, romanNoseArch: 1.15,
    hornLength: 0.34, hornCurve: -0.42, hasBeard: true,
    primary: "#EFEAE1", secondary: "#8C4420", accent: "#B86B3B", hornColor: "#2B2523",
  },
  BLACKBERRY_MIX: {
    id: "BLACKBERRY_MIX", name: "Blackberry Crossbreed",
    heightScale: 1.10, widthScale: 1.09, legLengthScale: 1.05,
    earLength: 0.48, earDroopAngle: 0.25, romanNoseArch: 1.18,
    hornLength: 0.38, hornCurve: -0.48, hasBeard: true,
    primary: "#6F3620", secondary: "#1A1615", accent: "#DFC39D", hornColor: "#2B2523",
  },
};

const FALLBACK = BREED_SPECS.JAMNAPARI_MIX;

/** Map the dataset's breed strings onto the four twin breed specs. */
export function breedSpec(breed: string): BreedSpec {
  const b = (breed ?? "").toLowerCase();
  if (b.includes("jamnapari") && b.includes("boer")) return BREED_SPECS.JAMNAPARI_MIX;
  if (b.includes("jamnapari")) return b.includes("mix") ? BREED_SPECS.JAMNAPARI_MIX : BREED_SPECS.JAMNAPARI;
  if (b.includes("boer")) return BREED_SPECS.BLACKBERRY_MIX;
  if (b.includes("katjang") || b.includes("kacang") || b.includes("blackberry")) return b.includes("mix") ? BREED_SPECS.BLACKBERRY_MIX : BREED_SPECS.BLACKBERRY;
  return FALLBACK;
}

/** Procedural canvas coat texture per breed, cached (reference section 2). */
const coatCache = new Map<string, THREE.CanvasTexture>();
function coatTexture(spec: BreedSpec): THREE.CanvasTexture {
  const cached = coatCache.get(spec.id);
  if (cached) return cached;
  const canvas = document.createElement("canvas");
  canvas.width = 256; canvas.height = 256;
  const ctx = canvas.getContext("2d")!;
  if (spec.id === "JAMNAPARI") {
    ctx.fillStyle = "#F5F1E6"; ctx.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 450; i++) {
      ctx.fillStyle = i % 3 === 0 ? "rgba(218,205,185,0.35)" : "rgba(255,255,255,0.4)";
      ctx.fillRect(Math.random() * 256, Math.random() * 256, 1, 4);
    }
    ctx.fillStyle = "rgba(122,68,34,0.16)";
    for (let p = 0; p < 5; p++) {
      ctx.beginPath(); ctx.arc(50 + p * 45, 60 + (p % 3) * 40, 14, 0, Math.PI * 2); ctx.fill();
    }
  } else if (spec.id === "BLACKBERRY") {
    const g = ctx.createLinearGradient(0, 0, 256, 256);
    g.addColorStop(0, "#161312"); g.addColorStop(0.5, "#271917"); g.addColorStop(1, "#141110");
    ctx.fillStyle = g; ctx.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 450; i++) {
      ctx.fillStyle = i % 4 === 0 ? "rgba(105,42,34,0.32)" : "rgba(45,36,34,0.45)";
      ctx.fillRect(Math.random() * 256, Math.random() * 256, 1, 4);
    }
  } else if (spec.id === "JAMNAPARI_MIX") {
    ctx.fillStyle = "#EFE9DD"; ctx.fillRect(0, 0, 256, 256);
    ctx.fillStyle = "#8F4722";
    for (let p = 0; p < 9; p++) {
      ctx.beginPath();
      ctx.ellipse(40 + (p * 37) % 210, 30 + (p * 53) % 210, 12 + (p % 4) * 5, 8 + (p % 3) * 4, (p % 5) * 0.4, 0, Math.PI * 2);
      ctx.fill();
    }
    for (let i = 0; i < 400; i++) {
      ctx.fillStyle = i % 2 === 0 ? "rgba(143,71,34,0.2)" : "rgba(255,250,240,0.35)";
      ctx.fillRect(Math.random() * 256, Math.random() * 256, 1, 3);
    }
  } else {
    // BLACKBERRY_MIX: mahogany base with dark dorsal saddle
    const g = ctx.createLinearGradient(0, 0, 0, 256);
    g.addColorStop(0, "#1B1615"); g.addColorStop(0.45, "#68311D");
    g.addColorStop(0.85, "#8A4829"); g.addColorStop(1, "#D7BA94");
    ctx.fillStyle = g; ctx.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 450; i++) {
      ctx.fillStyle = i % 3 === 0 ? "rgba(24,20,19,0.38)" : "rgba(215,186,148,0.22)";
      ctx.fillRect(Math.random() * 256, Math.random() * 256, 2, 4);
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping; tex.wrapT = THREE.RepeatWrapping;
  coatCache.set(spec.id, tex);
  return tex;
}

/**
 * Zone-based layout (data-driven, unchanged semantics): health status
 * decides the pen, presence decides "outside".
 */
export function goatLayout(index: number, missing: boolean): {
  position: [number, number, number];
  rotationY: number;
  scale: number;
  fur: string;
} {
  const rnd = mulberry32(index * 2654435761 + 7);
  let position: [number, number, number];
  if (missing) {
    position = [15.5 + rnd() * 3, 0, 2 + rnd() * 5];
  } else {
    const cols = 6;
    const gx = index % cols, gz = Math.floor(index / cols);
    position = [-9.5 + gx * 3.8 + (rnd() - 0.5) * 1.2, 0, -5.8 + gz * 3.0 + (rnd() - 0.5) * 1.2];
  }
  return { position, rotationY: rnd() * Math.PI * 2, scale: 0.85 + rnd() * 0.4, fur: "#e8e2d4" };
}

export function zoneLayout(goat: { goat_id: string; presence_status: string; health_status: string; breed?: string }, zoneIndex: number): {
  position: [number, number, number];
  rotationY: number;
  scale: number;
  fur: string;
} {
  const zone = getGoatZone(goat);
  const rnd = mulberry32(mulberrySeedFromId(goat.goat_id));
  let position: [number, number, number];
  if (zone === "outside") {
    position = [22 + rnd() * 3.5, 0, 3 + rnd() * 7];
  } else {
    // One room per goat: healthy → breed paddock (A/B/C/D),
    // sick → Fever Ward, critical → ICU.
    const room = penRoomForGoat(goat);
    position = room
      ? getStableZonePosition(room, goat.goat_id, mulberrySeedFromId(goat.goat_id) % room.capacity)
      : healthyZonePosition(goat.goat_id, zoneIndex, 25, goat.breed);
  }
  return { position, rotationY: rnd() * Math.PI * 2, scale: 0.85 + rnd() * 0.4, fur: "#e8e2d4" };
}

function mulberrySeedFromId(id: string): number {
  let h = 0;
  for (let i = 0; i < id.length; i++) h = (Math.imul(31, h) + id.charCodeAt(i)) | 0;
  return Math.abs(h);
}

interface WanderState {
  target: { x: number; z: number } | null;
  wait: number;
  facing: number;
}

/**
 * Wander bounds = the goat's OWN room (breed paddock / fever / ICU).
 * Goats never leave their small room; the missing goat roams its outside
 * display strip.
 */
function zoneBounds(goat: GoatLike): { minX: number; maxX: number; minZ: number; maxZ: number } {
  return penBounds(goat) ?? { minX: 20.5, maxX: 26, minZ: 2, maxZ: 11 };
}

function pickWanderTarget(goat: GoatLike, fromX?: number, fromZ?: number): { x: number; z: number } {
  const b = zoneBounds(goat);
  if (fromX != null && fromZ != null) {
    const r = 2 + Math.random() * 3;
    const ang = Math.random() * Math.PI * 2;
    return {
      x: Math.min(b.maxX, Math.max(b.minX, fromX + Math.cos(ang) * r)),
      z: Math.min(b.maxZ, Math.max(b.minZ, fromZ + Math.sin(ang) * r)),
    };
  }
  return { x: b.minX + Math.random() * (b.maxX - b.minX), z: b.minZ + Math.random() * (b.maxZ - b.minZ) };
}

/**
 * Live world XZ position per goat, updated every frame by GoatModel. The
 * camera controller reads this so goat-focus flies to where the goat
 * actually is while wandering, not its static layout spot.
 */
export const liveGoatPositions = new Map<string, { x: number; z: number }>();

export type GoatLayout = ReturnType<typeof goatLayout>;

export interface GoatLike {
  goat_id: string;
  presence_status: string;
  health_status: string;
  breed?: string;
}

export function useStatusColor(goat: Parameters<typeof statusColor>[0]) {
  return COLORS[statusColor(goat)];
}

/** Live rotation (facing) per goat so the focus camera can frame the face. */
const liveGoatFacings = new Map<string, number>();

/**
 * Realistic breed goat built to the reference twin's morphology:
 * organic multi-part torso (barrel/chest/rump + saddle & udder), articulated
 * neck with IoT collar + status beacon, breed-sculpted head with Roman nose,
 * big expressive eyes, pendulous ears with RFID tag, scimitar horns,
 * upright tail, multi-joint legs with cloven hooves, ground status ring
 * and a floating ID billboard. Clickable via group onClick.
 */
export function GoatModel({ goat, index, selected, onClick, children, layout: layoutProp }: {
  goat: Parameters<typeof statusColor>[0] & { breed?: string; pregnant?: boolean; days_pregnant?: number };
  index: number;
  selected: boolean;
  onClick: () => void;
  children?: (statusColorHex: string) => React.ReactNode;
  layout?: GoatLayout;
}) {
  const layout = useMemo(
    () => layoutProp ?? goatLayout(index, goat.presence_status === "missing"),
    [layoutProp, index, goat.presence_status]
  );
  const group = useRef<THREE.Group>(null);
  const head = useRef<THREE.Group>(null);
  const neck = useRef<THREE.Group>(null);
  const tail = useRef<THREE.Group>(null);
  const ring = useRef<THREE.Mesh>(null);
  const legFL = useRef<THREE.Group>(null);
  const legFR = useRef<THREE.Group>(null);
  const legBL = useRef<THREE.Group>(null);
  const legBR = useRef<THREE.Group>(null);
  const statusHex = COLORS[statusColor(goat)];
  const grazing = goat.presence_status !== "missing";
  const wander = useRef<WanderState>({ target: null, wait: 1 + Math.random() * 4, facing: layout.rotationY });

  const spec = useMemo(() => breedSpec(goat.breed ?? ""), [goat.breed]);

  const mats = useMemo(() => {
    const coat = coatTexture(spec);
    return {
      primary: new THREE.MeshStandardMaterial({ color: spec.primary, map: coat, roughness: 0.82 }),
      secondary: new THREE.MeshStandardMaterial({ color: spec.secondary, map: coat, roughness: 0.84 }),
      accent: new THREE.MeshStandardMaterial({ color: spec.accent, roughness: 0.85 }),
      horn: new THREE.MeshStandardMaterial({ color: spec.hornColor, roughness: 0.45, metalness: 0.15 }),
      hoof: new THREE.MeshStandardMaterial({ color: "#221e1d", roughness: 0.6 }),
      muzzle: new THREE.MeshStandardMaterial({ color: "#4a3b36", roughness: 0.65 }),
      nose: new THREE.MeshStandardMaterial({ color: "#e5989b", roughness: 0.45 }),
      collar: new THREE.MeshStandardMaterial({ color: "#1e293b", roughness: 0.4 }),
    };
  }, [spec]);

  useFrame(({ clock }, delta) => {
    const t = clock.elapsedTime + index * 1.7;
    if (group.current) {
      liveGoatPositions.set(goat.goat_id, { x: group.current.position.x, z: group.current.position.z });
      liveGoatFacings.set(goat.goat_id, group.current.rotation.y);

      // Focused (selected): stand static for inspection.
      if (selected) {
        group.current.position.y = Math.sin(t * 0.9) * 0.008;
        if (head.current) head.current.rotation.x = THREE.MathUtils.lerp(head.current.rotation.x, 0.02, Math.min(1, delta * 5));
        if (tail.current) tail.current.rotation.z = Math.sin(t * 2.4) * 0.12;
        wander.current.target = null;
        return;
      }

      // Idle sway + grazing head dip.
      group.current.position.y = Math.sin(t * 1.2) * 0.02;
      if (head.current) {
        const graze = Math.max(0, Math.sin(t * 0.35)) ** 3;
        head.current.rotation.x = grazing ? graze * 0.9 : Math.sin(t * 0.8) * 0.15;
      }
      if (tail.current) tail.current.rotation.x = -0.55 + Math.sin(t * 3.1) * 0.3; // upright wag
      if (ring.current) {
        (ring.current.material as THREE.MeshBasicMaterial).opacity = statusColor(goat) === "green" ? 0.32 : 0.75;
      }

      // Wander: short strolls near the current spot.
      const w = wander.current;
      w.wait -= delta;
      if (w.wait <= 0) {
        if (w.target) {
          w.target = null;
          w.wait = 3 + Math.random() * 9;
        } else {
          w.target = pickWanderTarget(goat, group.current.position.x, group.current.position.z);
          w.wait = 30;
        }
      }
      if (w.target) {
        const px = group.current.position.x, pz = group.current.position.z;
        const dx = w.target.x - px, dz = w.target.z - pz;
        const dist = Math.hypot(dx, dz);
        const speed = 0.55;
        if (dist < 0.3) {
          w.target = null;
          w.wait = 3 + Math.random() * 9;
        } else {
          const step = Math.min(dist, speed * delta);
          group.current.position.x = px + (dx / dist) * step;
          group.current.position.z = pz + (dz / dist) * step;
          const targetFacing = Math.atan2(dx, dz);
          let diff = targetFacing - w.facing;
          while (diff > Math.PI) diff -= Math.PI * 2;
          while (diff < -Math.PI) diff += Math.PI * 2;
          w.facing += diff * Math.min(1, delta * 6);
          group.current.rotation.y = w.facing;
          group.current.position.y = Math.abs(Math.sin(clock.elapsedTime * 6 + index)) * 0.05;
          // Walking leg swing.
          const swing = Math.sin(clock.elapsedTime * 6 + index) * 0.4;
          if (legFL.current) legFL.current.rotation.x = swing;
          if (legFR.current) legFR.current.rotation.x = -swing;
          if (legBL.current) legBL.current.rotation.x = -swing;
          if (legBR.current) legBR.current.rotation.x = swing;
        }
      } else {
        // Legs settle when idle.
        for (const l of [legFL, legFR, legBL, legBR]) {
          if (l.current) l.current.rotation.x *= 0.85;
        }
      }

      // Missing goat: clamped sway near its spot.
      if (goat.presence_status === "missing") {
        const sway = Math.sin(clock.elapsedTime * 0.25 + index) * 0.6;
        group.current.position.x = layout.position[0] + sway;
      }

      // HARD CLAMP: whatever happens (stale layout, drift, sway), a penned
      // goat can never leave its room — enforced every frame.
      const b = zoneBounds(goat);
      if (goat.presence_status !== "missing") {
        group.current.position.x = Math.min(b.maxX, Math.max(b.minX, group.current.position.x));
        group.current.position.z = Math.min(b.maxZ, Math.max(b.minZ, group.current.position.z));
      }
    }
  });

  const legH = 0.72 * spec.legLengthScale;
  const torsoY = legH;
  const kidFactor = 1; // dataset has ages; scale handled per-goat below if kid

  const legPositions = [
    { key: "FL", x: -0.18 * spec.widthScale, z: 0.4, ref: legFL },
    { key: "FR", x: 0.18 * spec.widthScale, z: 0.4, ref: legFR },
    { key: "BL", x: -0.19 * spec.widthScale, z: -0.4, ref: legBL },
    { key: "BR", x: 0.19 * spec.widthScale, z: -0.4, ref: legBR },
  ];

  return (
    <group
      ref={group}
      position={layout.position}
      rotation={[0, layout.rotationY, 0]}
      scale={layout.scale * spec.heightScale * (selected ? 1.05 : 1)}
      onClick={onClick}
    >
      {/* ===== A. Organic multi-part torso ===== */}
      <group position={[0, torsoY, 0]}>
        {/* Barrel / ribcage */}
        <mesh castShadow receiveShadow scale={[0.88 * spec.widthScale, 0.92, 1.48]}>
          <sphereGeometry args={[0.36, 18, 16]} />
          <primitive object={mats.primary} attach="material" />
        </mesh>
        {/* Fore-chest (breed secondary colour — chestnut/dark head tone) */}
        <mesh position={[0, 0.04, 0.36]} castShadow scale={[0.86 * spec.widthScale, 0.95, 0.95]}>
          <sphereGeometry args={[0.31, 16, 14]} />
          <primitive object={mats.secondary} attach="material" />
        </mesh>
        {/* Rump */}
        <mesh position={[0, 0.06, -0.38]} castShadow scale={[0.86 * spec.widthScale, 0.95, 0.92]}>
          <sphereGeometry args={[0.32, 16, 14]} />
          <primitive object={mats.primary} attach="material" />
        </mesh>
        {/* Dorsal saddle for Blackberry Mix */}
        {spec.id === "BLACKBERRY_MIX" && (
          <mesh position={[0, 0.06, 0]} castShadow scale={[0.84 * spec.widthScale, 0.72, 1.32]}>
            <sphereGeometry args={[0.365, 16, 14]} />
            <primitive object={mats.secondary} attach="material" />
          </mesh>
        )}
        {/* Pregnant big stomach (scales with gestation progress) */}
        {goat.pregnant && (
          <mesh
            position={[0, -0.09, -0.05]}
            castShadow
            receiveShadow
            scale={[
              (1.22 + 0.28 * Math.min(1, (goat.days_pregnant ?? 90) / 150)) * spec.widthScale,
              1.18 + 0.2 * Math.min(1, (goat.days_pregnant ?? 90) / 150),
              1.32,
            ]}
          >
            <sphereGeometry args={[0.37, 18, 16]} />
            <primitive object={mats.primary} attach="material" />
          </mesh>
        )}
        {/* Pre-kidding 1-week maternity aura (<= 7 days remaining) */}
        {goat.pregnant && (goat.days_pregnant ?? 0) >= 143 && (
          <mesh position={[0, -torsoY + 0.035, 0]} rotation={[-Math.PI / 2, 0, 0]}>
            <ringGeometry args={[0.62, 0.76, 28]} />
            <meshBasicMaterial color="#ec4899" transparent opacity={0.72} side={THREE.DoubleSide} />
          </mesh>
        )}
        {/* Udder */}
        <mesh position={[0, -0.26, -0.25]} scale={[0.9, 1.1, 1.1]}>
          <sphereGeometry args={[0.14, 12, 10]} />
          <meshStandardMaterial color="#e6b8af" roughness={0.7} />
        </mesh>

        {/* ===== B. Articulated neck + IoT collar ===== */}
        <group ref={neck} position={[0, 0.22, 0.48]}>
          <mesh position={[0, 0.22, 0.1]} rotation={[Math.PI / 5.5, 0, 0]} castShadow>
            <cylinderGeometry args={[0.14, 0.2, 0.52, 14]} />
            <primitive object={mats.secondary} attach="material" />
          </mesh>
          {/* Dewlap fold for Jamnapari lines */}
          {(spec.id === "JAMNAPARI" || spec.id === "JAMNAPARI_MIX") && (
            <mesh position={[0, 0.16, 0.18]} rotation={[Math.PI / 5.5, 0, 0]}>
              <boxGeometry args={[0.06, 0.34, 0.14]} />
              <primitive object={mats.secondary} attach="material" />
            </mesh>
          )}
          {/* IoT telemetry collar + status beacon */}
          <mesh position={[0, 0.15, 0.08]} rotation={[Math.PI / 2 + 0.45, 0, 0]}>
            <torusGeometry args={[0.175, 0.028, 10, 24]} />
            <primitive object={mats.collar} attach="material" />
          </mesh>
          <mesh position={[0, 0.07, 0.23]}>
            <boxGeometry args={[0.09, 0.09, 0.07]} />
            <meshBasicMaterial color={statusHex} />
          </mesh>

          {/* ===== Breed-sculpted head ===== */}
          <group ref={head} position={[0, 0.46, 0.22]}>
            {/* Cranium */}
            <mesh castShadow scale={[0.88, 0.92, 1.05]}>
              <sphereGeometry args={[0.18, 16, 14]} />
              <primitive object={mats.secondary} attach="material" />
            </mesh>
            {/* Nasal bridge — Roman arch scaled per breed */}
            <mesh position={[0, -0.04, 0.19]} rotation={[Math.PI / 2 + 0.22, 0, 0]} scale={[0.85, 1, spec.romanNoseArch]} castShadow>
              <cylinderGeometry args={[0.095, 0.135, 0.3, 14]} />
              <primitive object={mats.secondary} attach="material" />
            </mesh>
            {/* Roman crest */}
            {spec.romanNoseArch > 1.05 && (
              <mesh position={[0, 0.015, 0.2]} scale={[0.72, 0.78 * spec.romanNoseArch, 1.45]}>
                <sphereGeometry args={[0.105, 14, 12]} />
                <primitive object={mats.secondary} attach="material" />
              </mesh>
            )}
            {/* Muzzle + pink nose tip */}
            <mesh position={[0, -0.085, 0.325]} scale={[0.92, 0.78, 0.88]}>
              <sphereGeometry args={[0.095, 14, 12]} />
              <primitive object={mats.muzzle} attach="material" />
            </mesh>
            <mesh position={[0, -0.065, 0.395]} scale={[1.15, 0.75, 0.65]}>
              <sphereGeometry args={[0.048, 12, 10]} />
              <primitive object={mats.nose} attach="material" />
            </mesh>

            {/* Big expressive eyes: white sclera, gold iris, glossy pupil, catchlights */}
            {[-1, 1].map((side) => (
              <group key={side} position={[side * 0.145, 0.052, 0.125]} rotation={[0, side * 0.48, 0]}>
                <mesh scale={[0.55, 1.08, 1.05]}>
                  <sphereGeometry args={[0.058, 12, 12]} />
                  <meshBasicMaterial color="#ffffff" />
                </mesh>
                <mesh position={[side * 0.014, 0, 0.012]} scale={[0.58, 1.04, 1.02]}>
                  <sphereGeometry args={[0.048, 12, 12]} />
                  <meshBasicMaterial color="#f59e0b" />
                </mesh>
                <mesh position={[side * 0.022, 0, 0.018]} scale={[0.62, 1.02, 0.98]}>
                  <sphereGeometry args={[0.039, 12, 12]} />
                  <meshBasicMaterial color="#110b09" />
                </mesh>
                {/* Starry catchlights */}
                <mesh position={[side * 0.038, 0.018, 0.028]}>
                  <sphereGeometry args={[0.016, 8, 8]} />
                  <meshBasicMaterial color="#ffffff" />
                </mesh>
                <mesh position={[side * 0.036, -0.016, 0.005]}>
                  <sphereGeometry args={[0.009, 8, 8]} />
                  <meshBasicMaterial color="#ffffff" />
                </mesh>
                {/* Rosy cheek blush */}
                <mesh position={[side * 0.148, -0.022, 0.155]} scale={[0.45, 0.68, 1.15]}>
                  <sphereGeometry args={[0.036, 8, 8]} />
                  <meshBasicMaterial color="#f472b6" transparent opacity={0.42} />
                </mesh>
                {/* Brow accent */}
                <mesh position={[side * 0.132, 0.115, 0.125]} scale={[0.75, 0.65, 1.25]}>
                  <sphereGeometry args={[0.034, 8, 8]} />
                  <primitive object={spec.id.startsWith("BLACKBERRY") ? mats.accent : mats.primary} attach="material" />
                </mesh>
              </group>
            ))}

            {/* Chin beard */}
            {(spec.hasBeard || goat.sex === "male") && (
              <mesh position={[0, -0.2, 0.24]} rotation={[Math.PI + 0.25, 0, 0]}>
                <coneGeometry args={[0.055, 0.2, 8]} />
                <primitive object={mats.secondary} attach="material" />
              </mesh>
            )}

            {/* Pendulous breed ears + yellow RFID ear tag (right ear) */}
            {[-1, 1].map((side) => (
              <group key={side} position={[side * 0.15, 0.02, -0.02]}>
                <mesh position={[side * 0.06, -spec.earLength * 0.48, 0.02]} rotation={[0.12, 0, side * spec.earDroopAngle]} scale={[0.42, 1, 1.15]} castShadow>
                  <cylinderGeometry args={[0.032, 0.068, spec.earLength, 12]} />
                  <primitive object={mats.secondary} attach="material" />
                </mesh>
                {spec.earLength > 0.42 && (
                  <mesh position={[side * 0.11, -spec.earLength * 0.92, 0.05]} scale={[0.45, 0.7, 1.1]}>
                    <sphereGeometry args={[0.055, 10, 8]} />
                    <primitive object={mats.secondary} attach="material" />
                  </mesh>
                )}
                {side === 1 && (
                  <mesh position={[0.07, -0.14, 0.05]}>
                    <boxGeometry args={[0.07, 0.05, 0.02]} />
                    <meshBasicMaterial color="#facc15" />
                  </mesh>
                )}
              </group>
            ))}

            {/* Scimitar horns */}
            {[-1, 1].map((side) => (
              <mesh
                key={side}
                position={[side * 0.105, spec.hornLength * 0.42, -0.09]}
                rotation={[spec.hornCurve, 0, side * -0.22]}
                castShadow
              >
                <coneGeometry args={[0.042, spec.hornLength, 10]} />
                <primitive object={mats.horn} attach="material" />
              </mesh>
            ))}
          </group>
        </group>

        {/* ===== Upright caprine tail ===== */}
        <group ref={tail} position={[0, 0.18, -0.66]}>
          <mesh position={[0, 0.09, -0.05]} rotation={[-0.55, 0, 0]}>
            <coneGeometry args={[0.055, 0.24, 8]} />
            <primitive object={mats.secondary} attach="material" />
          </mesh>
        </group>
      </group>

      {/* ===== F. Multi-joint legs with cloven hooves ===== */}
      {legPositions.map((lp) => (
        <group key={lp.key} ref={lp.ref} position={[lp.x, legH, lp.z]}>
          <mesh position={[0, -legH * 0.26, 0]} castShadow>
            <cylinderGeometry args={[0.085, 0.062, legH * 0.55, 10]} />
            <primitive object={mats.primary} attach="material" />
          </mesh>
          <group position={[0, -legH * 0.52, 0]}>
            <mesh position={[0, -legH * 0.22, 0]} castShadow>
              <cylinderGeometry args={[0.055, 0.044, legH * 0.48, 10]} />
              <primitive object={spec.id === "BLACKBERRY_MIX" ? mats.accent : mats.primary} attach="material" />
            </mesh>
            <mesh position={[0, -legH * 0.46, 0.015]}>
              <cylinderGeometry args={[0.048, 0.062, 0.09, 10]} />
              <primitive object={mats.hoof} attach="material" />
            </mesh>
          </group>
        </group>
      ))}

      {/* ===== G. Biosecurity ground ring + floating ID badge ===== */}
      <mesh ref={ring} position={[0, 0.03, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[0.55, 0.68, 32]} />
        <meshBasicMaterial color={statusHex} side={THREE.DoubleSide} transparent opacity={0.32} depthWrite={false} />
      </mesh>

      {/* Floating ID badge that lays FLAT on the ground in God View so the
          tags read like 2D stickers from directly overhead. */}
      <TiltBillboard height={1.95 * spec.heightScale}>
        <mesh position={[0, 0, -0.02]}>
          <planeGeometry args={[1.1, 0.34]} />
          <meshBasicMaterial color={statusHex} transparent opacity={0.9} depthWrite={false} side={THREE.DoubleSide} />
        </mesh>
        <mesh position={[0, 0, -0.03]}>
          <planeGeometry args={[1.16, 0.4]} />
          <meshBasicMaterial color="#ffffff" transparent opacity={0.3} depthWrite={false} side={THREE.DoubleSide} />
        </mesh>
        <Text fontSize={0.17} color="#ffffff" anchorX="center" anchorY="middle" outlineWidth={0.012} outlineColor="#1e2a30" fontWeight="bold">
          {goat.goat_id}
        </Text>
      </TiltBillboard>

      {/* Invisible enlarged hitbox for reliable clicking from altitude. */}
      <mesh position={[0, 0.75 * spec.heightScale, 0]} onClick={onClick}>
        <cylinderGeometry args={[0.75, 0.75, 1.8 * spec.heightScale, 8]} />
        <meshBasicMaterial transparent opacity={0} depthWrite={false} />
      </mesh>
      {children?.(statusHex)}
    </group>
  );
}

/** Facing (rotation.y) a goat currently has, for framing face-on closeups. */
export function goatFacing(goatId: string, fallback: number): number {
  return liveGoatFacings.get(goatId) ?? fallback;
}
