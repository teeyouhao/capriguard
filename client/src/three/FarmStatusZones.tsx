import { useMemo } from "react";
import { Text } from "@react-three/drei";
import * as THREE from "three";
import { ZONE_DEFS, type FarmZoneDefinition } from "./zones";

/**
 * Internal status pens: fences generated from zone definitions (post
 * spacing + gate position), signs, and subtle ground boundary markers.
 * Reuses the outer fence's visual language but slightly shorter.
 */

const POST_SPACING = 1.55;
const RAIL_HEIGHTS = [0.62, 0.34];

function FenceSegment({ from, to, height = 0.92 }: { from: [number, number]; to: [number, number]; height?: number }) {
  const { posts, rails } = useMemo(() => {
    const [x1, z1] = from, [x2, z2] = to;
    const dx = x2 - x1, dz = z2 - z1;
    const len = Math.hypot(dx, dz);
    const count = Math.max(2, Math.round(len / POST_SPACING) + 1);
    const posts: Array<[number, number]> = [];
    const rails: Array<{ pos: [number, number, number]; rotY: number; len: number }> = [];
    for (let i = 0; i < count; i++) {
      const t = i / (count - 1);
      posts.push([x1 + dx * t, z1 + dz * t]);
    }
    for (const h of RAIL_HEIGHTS) {
      rails.push({
        pos: [(x1 + x2) / 2, h, (z1 + z2) / 2],
        rotY: Math.abs(dx) > Math.abs(dz) ? 0 : Math.PI / 2,
        len,
      });
    }
    return { posts, rails };
  }, [from, to]);

  return (
    <group>
      {posts.map(([x, z], i) => (
        <mesh key={`p${i}`} position={[x, height / 2, z]} castShadow>
          <boxGeometry args={[0.12, height, 0.12]} />
          <meshStandardMaterial color="#8a6a48" roughness={0.95} />
        </mesh>
      ))}
      {rails.map((r, i) => (
        <mesh key={`r${i}`} position={r.pos} rotation={[0, r.rotY, 0]}>
          <boxGeometry args={r.rotY === 0 ? [r.len, 0.07, 0.05] : [0.05, 0.07, r.len]} />
          <meshStandardMaterial color="#a08050" />
        </mesh>
      ))}
    </group>
  );
}

/** Gate opening on one side of the pen: two hinge posts framing the gap,
 *  with a coloured lintel bar overhead. Straight geometry only — angled
 *  plank wings read as broken fence in the top-down god view. */
function PenGate({ zone, position, rotation }: { zone: FarmZoneDefinition; position: [number, number]; rotation: number }) {
  const color = zone.color;
  return (
    <group position={[position[0], 0, position[1]]} rotation={[0, rotation, 0]}>
      {/* Hinge posts at the gap edges */}
      {[-1, 1].map((sign) => (
        <mesh key={sign} position={[sign * 0.85, 0.55, 0]} castShadow>
          <boxGeometry args={[0.12, 1.1, 0.12]} />
          <meshStandardMaterial color="#8a6a48" roughness={0.95} />
        </mesh>
      ))}
      {/* Coloured lintel over the gap marks the gate without diagonal planks */}
      <mesh position={[0, 1.02, 0]}>
        <boxGeometry args={[1.6, 0.09, 0.09]} />
        <meshStandardMaterial color={color} emissive={color} emissiveIntensity={0.25} roughness={0.8} />
      </mesh>
    </group>
  );
}

function ZoneSign({ zone }: { zone: FarmZoneDefinition }) {
  const critical = zone.id === "critical";
  return (
    <group position={[zone.center[0], 1.7, zone.center[1] + zone.depth / 2 - 0.9]}>
      {/* Post + plate; Text faces +Z toward the central path and camera */}
      <mesh position={[0, -0.7, 0]} castShadow>
        <cylinderGeometry args={[0.05, 0.05, 1.4, 8]} />
        <meshStandardMaterial color="#6e5238" />
      </mesh>
      <mesh>
        <planeGeometry args={[2.1, 0.56]} />
        <meshBasicMaterial color="#ffffff" transparent opacity={0.85} />
      </mesh>
      {/* Rail (non-colour cue) */}
      <mesh position={[-0.98, 0, 0.005]}>
        <planeGeometry args={[0.08, 0.56]} />
        <meshBasicMaterial color={zone.color} />
      </mesh>
      {/* Icon: cross for critical, triangle for observation */}
      {critical ? (
        <group position={[-0.7, 0, 0.01]}>
          <mesh><planeGeometry args={[0.2, 0.06]} /><meshBasicMaterial color={zone.color} /></mesh>
          <mesh rotation={[0, 0, Math.PI / 2]}><planeGeometry args={[0.2, 0.06]} /><meshBasicMaterial color={zone.color} /></mesh>
        </group>
      ) : (
        <mesh position={[-0.7, 0, 0.01]} rotation={[0, 0, Math.PI]}>
          <coneGeometry args={[0.13, 0.24, 3]} />
          <meshBasicMaterial color={zone.color} />
        </mesh>
      )}
      <Text position={[-0.52, 0.1, 0.01]} fontSize={0.19} color="#1c2733" anchorX="left" outlineWidth={0.008} outlineColor="#ffffff">
        {zone.label}
      </Text>
      <Text position={[-0.52, -0.14, 0.01]} fontSize={0.14} color={zone.color} anchorX="left" outlineWidth={0.006} outlineColor="#ffffff">
        {zone.id === "critical" ? "Isolation" : "Observation pen"}
      </Text>
    </group>
  );
}

/** Ground tint per zone. Healthy is a light green wash; sick/critical subtle. */
function ZoneGroundMarker({ zone }: { zone: FarmZoneDefinition }) {
  const color = zone.id === "critical" ? "#ff5d5d" : zone.id === "sick" ? "#f5b84b" : "#1ea95f";
  const opacity = zone.id === "critical" ? 0.1 : zone.id === "sick" ? 0.08 : 0.05;
  return (
    <group position={[zone.center[0], 0.03, zone.center[1]]}>
      <mesh rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[zone.width, zone.depth]} />
        <meshBasicMaterial color={color} transparent opacity={opacity} depthWrite={false} />
      </mesh>
      {/* Thin boundary outline */}
      {(
        [
          [0, zone.depth / 2, zone.width, 0.06],
          [0, -zone.depth / 2, zone.width, 0.06],
          [zone.width / 2, 0, 0.06, zone.depth],
          [-zone.width / 2, 0, 0.06, zone.depth],
        ] as Array<[number, number, number, number]>
      ).map(([x, z, w, d], i) => (
        <mesh key={i} position={[x, 0.005, z]} rotation={[-Math.PI / 2, 0, 0]}>
          <planeGeometry args={[w, d]} />
          <meshBasicMaterial color={color} transparent opacity={0.28} depthWrite={false} />
        </mesh>
      ))}
    </group>
  );
}

/** All internal status zones (incl. the fenced Healthy Herd Area). */
export function FarmStatusZones({ counts }: { counts: Record<string, number> }) {
  const pens = useMemo(() => ZONE_DEFS.map((zone) => buildPen(zone)), []);
  return (
    <group>
      {pens.map(({ zone, fences, gate }) => (
        <group key={zone.id}>
          {/* The big healthy area gets only a sign, light outline and fence — no heavy tint overlay */}
          {zone.id !== "healthy" && <ZoneGroundMarker zone={zone} />}
          {fences.map((f, i) => <FenceSegment key={i} from={f.from} to={f.to} />)}
          <PenGate zone={zone} position={gate.position} rotation={gate.rotation} />
          <ZoneSign zone={zone} />
          <PenCountText zone={zone} count={counts[zone.id] ?? 0} />
        </group>
      ))}
    </group>
  );
}

function PenCountText({ zone, count }: { zone: FarmZoneDefinition; count: number }) {
  return (
    <Text
      position={[zone.center[0], 2.15, zone.center[1] - zone.depth / 2 + 0.9]}
      fontSize={0.22}
      color={zone.color}
      anchorX="center"
      outlineWidth={0.01}
      outlineColor="#ffffff"
    >
      {`${zone.label} · ${count}`}
    </Text>
  );
}

/** Generate fence segments (with a gate gap) from the zone definition. */
function buildPen(zone: FarmZoneDefinition) {
  const { center, width, depth, gateSide } = zone;
  const hw = width / 2, hd = depth / 2;
  const x0 = center[0] - hw, x1 = center[0] + hw;
  const z0 = center[1] - hd, z1 = center[1] + hd;
  const gateLen = 1.5;

  // Four sides; the gate side is split into two segments leaving a gap.
  const sides: Array<{ from: [number, number]; to: [number, number] }> = [];
  const gapCenter: [number, number] =
    gateSide === "east" ? [x1, center[1]] :
    gateSide === "west" ? [x0, center[1]] :
    gateSide === "north" ? [center[0], z1] : [center[0], z0];

  const addSide = (a: [number, number], b: [number, number], axis: "x" | "z") => {
    const [gapStart, gapEnd] = axis === "x"
      ? [gapCenter[0] - gateLen / 2, gapCenter[0] + gateLen / 2]
      : [gapCenter[1] - gateLen / 2, gapCenter[1] + gateLen / 2];
    const key = axis === "x" ? 0 : 1;
    const other = axis === "x" ? a[1] : a[0];
    void other;
    // split along the moving axis
    const lo = Math.min(a[key], b[key]), hi = Math.max(a[key], b[key]);
    if (gapStart > lo && gapEnd < hi) {
      sides.push({
        from: axis === "x" ? [lo, other] : [other, lo],
        to: axis === "x" ? [gapStart, other] : [other, gapStart],
      });
      sides.push({
        from: axis === "x" ? [gapEnd, other] : [other, gapEnd],
        to: axis === "x" ? [hi, other] : [other, hi],
      });
    } else {
      sides.push({ from: a, to: b });
    }
  };

  addSide([x0, z0], [x1, z0], "x"); // south
  addSide([x0, z1], [x1, z1], "x"); // north
  addSide([x0, z0], [x0, z1], "z"); // west
  addSide([x1, z0], [x1, z1], "z"); // east (gate here)

  // Gate wings at the gap.
  const gateRotation = gateSide === "east" ? 0 : gateSide === "west" ? Math.PI : gateSide === "north" ? Math.PI / 2 : -Math.PI / 2;
  return {
    zone,
    fences: sides,
    gate: { position: gapCenter, rotation: gateRotation },
  };
}
