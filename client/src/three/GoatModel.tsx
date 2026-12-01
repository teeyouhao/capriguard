import { useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { statusColor } from "../components/ui";
import { getGoatZone, getStableZonePosition, healthyZonePosition, zoneDefFor } from "./zones";

const COLORS = { green: "#35c46f", amber: "#e9a13b", red: "#e5534b", grey: "#7d8694" };

/** Fur palette variations so 30 goats don't look identical. */
const FURS = ["#e8e2d4", "#d9cfc0", "#b98d5f", "#8a6a4a", "#6e5a45", "#c9b28a"];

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

/**
 * Zone-based layout: health status decides the pen, presence decides
 * "outside". Positions are deterministic per goat id (stable across
 * renders). Kept as a thin wrapper so existing call sites stay valid;
 * new call sites should use zoneLayout(goat, zoneIndex).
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
    // Virtual representation only — NOT a detected location.
    // Clearly OUTSIDE the enlarged fence (paddock is ±12 × ±8).
    position = [15.5 + rnd() * 3, 0, 2 + rnd() * 5];
  } else {
    const cols = 6;
    const gx = index % cols, gz = Math.floor(index / cols);
    // Spread across the enlarged paddock with margin from the fence.
    position = [-9.5 + gx * 3.8 + (rnd() - 0.5) * 1.2, 0, -5.8 + gz * 3.0 + (rnd() - 0.5) * 1.2];
  }
  return {
    position,
    rotationY: rnd() * Math.PI * 2,
    scale: 0.85 + rnd() * 0.4, // goats vary in size
    fur: FURS[index % FURS.length],
  };
}

/**
 * Zone-aware layout: computes the goat's zone from live status and returns
 * a stable deterministic position inside that pen.
 */
export function zoneLayout(goat: { goat_id: string; presence_status: string; health_status: string }, zoneIndex: number): {
  position: [number, number, number];
  rotationY: number;
  scale: number;
  fur: string;
} {
  const zone = getGoatZone(goat);
  const rnd = mulberry32(mulberrySeedFromId(goat.goat_id));
  let position: [number, number, number];
  if (zone === "outside") {
    // Virtual representation only — NOT a detected location.
    // Clearly OUTSIDE the enlarged fence (paddock is ±18 × ±12).
    position = [22 + rnd() * 3.5, 0, 3 + rnd() * 7];
  } else if (zone === "healthy") {
    position = healthyZonePosition(goat.goat_id, zoneIndex, 25);
  } else {
    const def = zoneDefFor(zone);
    position = def
      ? getStableZonePosition(def, goat.goat_id, zoneIndex)
      : healthyZonePosition(goat.goat_id, zoneIndex, 25);
  }
  return {
    position,
    rotationY: rnd() * Math.PI * 2,
    scale: 0.85 + rnd() * 0.4,
    fur: FURS[zoneIndex % FURS.length],
  };
}

function mulberrySeedFromId(id: string): number {
  let h = 0;
  for (let i = 0; i < id.length; i++) h = (Math.imul(31, h) + id.charCodeAt(i)) | 0;
  return Math.abs(h);
}

export type GoatLayout = ReturnType<typeof goatLayout>;

export interface GoatLike {
  goat_id: string;
  presence_status: string;
  health_status: string;
}

export function useStatusColor(goat: Parameters<typeof statusColor>[0]) {
  return COLORS[statusColor(goat)];
}

/**
 * Realistic procedural goat: rounded torso, sloped back, raised head with
 * muzzle, drooping ears, swept-back horns, four legs with hooves, tail,
 * and a status-lit collar ring. Clickable via group onClick.
 */
export function GoatModel({ goat, index, selected, onClick, children, layout: layoutProp }: {
  goat: Parameters<typeof statusColor>[0];
  index: number;
  selected: boolean;
  onClick: () => void;
  children?: (statusColorHex: string) => React.ReactNode;
  /** Precomputed zone layout; computed internally when omitted. */
  layout?: GoatLayout;
}) {
  const layout = useMemo(
    () => layoutProp ?? goatLayout(index, goat.presence_status === "missing"),
    [layoutProp, index, goat.presence_status]
  );
  const group = useRef<THREE.Group>(null);
  const head = useRef<THREE.Group>(null);
  const tail = useRef<THREE.Group>(null);
  const statusHex = COLORS[statusColor(goat)];
  const grazing = goat.presence_status !== "missing";

  useFrame(({ clock }) => {
    const t = clock.elapsedTime + index * 1.7;
    if (group.current) {
      // Idle sway + occasional head-lower grazing cycle.
      group.current.position.y = Math.sin(t * 1.2) * 0.02;
      if (head.current) {
        const graze = Math.max(0, Math.sin(t * 0.35)) ** 3;
        head.current.rotation.x = grazing ? graze * 0.9 : Math.sin(t * 0.8) * 0.15;
      }
      if (tail.current) {
        tail.current.rotation.z = Math.sin(t * 3.1) * 0.35;
      }
      // Missing goat slowly paces outside the fence.
      if (goat.presence_status === "missing") {
        group.current.position.x = layout.position[0] + Math.sin(clock.elapsedTime * 0.25 + index) * 0.6;
      }
    }
  });

  const furMat = <meshStandardMaterial color={layout.fur} roughness={0.9} />;
  const darkMat = <meshStandardMaterial color="#3a2f26" roughness={0.8} />;

  return (
    <group
      ref={group}
      position={layout.position}
      rotation={[0, layout.rotationY, 0]}
      scale={layout.scale * (selected ? 1.12 : 1)}
      onClick={onClick}
    >
      {/* Torso: rounded box-ish capsule, slightly tapered */}
      <mesh position={[0, 0.62, 0]} rotation={[Math.PI / 2, 0, 0]} castShadow>
        <capsuleGeometry args={[0.34, 0.55, 6, 14]} />
        {furMat}
      </mesh>
      {/* Chest / shoulders */}
      <mesh position={[0, 0.66, 0.32]} castShadow>
        <sphereGeometry args={[0.32, 12, 10]} />
        {furMat}
      </mesh>
      {/* Hindquarters */}
      <mesh position={[0, 0.64, -0.34]} castShadow>
        <sphereGeometry args={[0.3, 12, 10]} />
        {furMat}
      </mesh>
      {/* Neck: angled up toward head */}
      <mesh position={[0, 0.92, 0.42]} rotation={[0.7, 0, 0]}>
        <capsuleGeometry args={[0.13, 0.3, 4, 10]} />
        {furMat}
      </mesh>
      {/* Head group (grazing animation) */}
      <group ref={head} position={[0, 1.18, 0.58]}>
        {/* Skull */}
        <mesh castShadow>
          <sphereGeometry args={[0.17, 14, 12]} />
          {furMat}
        </mesh>
        {/* Muzzle */}
        <mesh position={[0, -0.04, 0.14]} rotation={[Math.PI / 2, 0, 0]}>
          <capsuleGeometry args={[0.09, 0.1, 4, 10]} />
          <meshStandardMaterial color="#c9b8a6" roughness={0.7} />
        </mesh>
        {/* Drooping ears */}
        <mesh position={[0.17, 0.03, 0.02]} rotation={[0, 0, -1.1]}>
          <capsuleGeometry args={[0.05, 0.14, 4, 8]} />
          <meshStandardMaterial color="#b5a48e" roughness={0.9} />
        </mesh>
        <mesh position={[-0.17, 0.03, 0.02]} rotation={[0, 0, 1.1]}>
          <capsuleGeometry args={[0.05, 0.14, 4, 8]} />
          <meshStandardMaterial color="#b5a48e" roughness={0.9} />
        </mesh>
        {/* Swept-back horns */}
        <mesh position={[0.08, 0.14, -0.02]} rotation={[-0.7, 0, 0.5]}>
          <coneGeometry args={[0.035, 0.22, 8]} />
          <meshStandardMaterial color="#8f8577" roughness={0.5} />
        </mesh>
        <mesh position={[-0.08, 0.14, -0.02]} rotation={[-0.7, 0, -0.5]}>
          <coneGeometry args={[0.035, 0.22, 8]} />
          <meshStandardMaterial color="#8f8577" roughness={0.5} />
        </mesh>
        {/* Eyes */}
        <mesh position={[0.11, 0.05, 0.1]}><sphereGeometry args={[0.022]} /><meshStandardMaterial color="#1c1512" /></mesh>
        <mesh position={[-0.11, 0.05, 0.1]}><sphereGeometry args={[0.022]} /><meshStandardMaterial color="#1c1512" /></mesh>
      </group>
      {/* Legs with hooves */}
      {[[-0.18, 0.3], [0.18, 0.3], [-0.18, -0.34], [0.18, -0.34]].map(([lx, lz], i) => (
        <group key={i} position={[lx, 0, lz]}>
          <mesh position={[0, 0.28, 0]}>
            <capsuleGeometry args={[0.06, 0.38, 4, 8]} />
            {furMat}
          </mesh>
          <mesh position={[0, 0.06, 0]}>
            <cylinderGeometry args={[0.07, 0.06, 0.1, 8]} />
            {darkMat}
          </mesh>
        </group>
      ))}
      {/* Tail */}
      <group ref={tail} position={[0, 0.78, -0.58]}>
        <mesh rotation={[0.5, 0, 0]}>
          <capsuleGeometry args={[0.045, 0.16, 4, 8]} />
          {furMat}
        </mesh>
      </group>
      {/* Invisible enlarged hitbox: reliable clicking from God View altitude.
          NOTE: visible={false} would be skipped by raycasting, so we use a
          fully transparent material instead. */}
      <mesh position={[0, 0.75, 0]} onClick={onClick}>
        <cylinderGeometry args={[0.75, 0.75, 1.8, 8]} />
        <meshBasicMaterial transparent opacity={0} depthWrite={false} />
      </mesh>
      {/* Status collar: soft glowing ring identifies health at a glance */}
      <mesh position={[0, 0.98, 0.36]} rotation={[Math.PI / 2, 0, 0]}>
        <torusGeometry args={[0.15, 0.035, 8, 20]} />
        <meshStandardMaterial color={statusHex} emissive={statusHex} emissiveIntensity={selected ? 1.4 : 0.5} />
      </mesh>
      {children?.(statusHex)}
    </group>
  );
}
