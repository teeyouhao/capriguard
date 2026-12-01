import { useMemo } from "react";
import { Text } from "@react-three/drei";
import { ZONE_DEFS, type FarmZoneDefinition } from "./zones";
import { FenceLine } from "./FenceLine";
import {
  penCorners,
  penSides,
  dedupeEdges,
  type FencePoint,
} from "./fenceGeometry";

/**
 * Internal status pens: closed rectangular perimeters generated from zone
 * definitions with a gate gap on the configured side. All fence geometry
 * renders through the shared FenceLine component; shared edges between
 * adjacent pens render exactly once.
 */

const GATE_WIDTH = 1.5;

/** Coloured lintel over a gate gap marks the opening without angled planks. */
function GateMarker({ zone, position }: { zone: FarmZoneDefinition; position: FencePoint }) {
  const color = zone.color;
  return (
    <group position={[position.x, 0, position.z]}>
      <mesh position={[0, 1.02, 0]}>
        <boxGeometry args={[GATE_WIDTH, 0.09, 0.09]} />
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
  const pens = useMemo(() => {
    // Build every pen as a closed 4-corner perimeter with a gate on its
    // configured side, then dedupe shared edges so each renders once.
    const perPen = ZONE_DEFS.map((zone) => {
      const corners = penCorners({ x: zone.center[0], z: zone.center[1] }, zone.width, zone.depth);
      const gateSide = zone.gateSide === "south" ? 0 : zone.gateSide === "east" ? 1 : zone.gateSide === "north" ? 2 : 3;
      return { zone, sides: penSides(corners, gateSide, { centerMeters: zone.width / 2, width: GATE_WIDTH }) };
    });
    const seen = new Set<string>();
    const out: Array<{ zone: FarmZoneDefinition; sides: typeof perPen[0]["sides"] }> = [];
    for (const pen of perPen) {
      const sides = dedupeEdges(pen.sides).filter((s) => {
        const key = s.from.x.toFixed(3) + "," + s.from.z.toFixed(3) + "|" + s.to.x.toFixed(3) + "," + s.to.z.toFixed(3);
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      });
      out.push({ zone: pen.zone, sides });
    }
    return out;
  }, []);
  return (
    <group>
      {pens.map(({ zone, sides }) => (
        <group key={zone.id}>
          {/* The big healthy area gets only a sign, light outline and fence — no heavy tint overlay */}
          {zone.id !== "healthy" && <ZoneGroundMarker zone={zone} />}
          {sides.map((s, i) => {
            const gate = s.gate;
            return (
              <group key={i}>
                <FenceLine
                  start={s.from}
                  end={s.to}
                  postSpacing={1.55}
                  postHeight={0.92}
                  railLevels={[0.62, 0.34]}
                  gate={gate ? { center: gateMetersToNormalized(s.from, s.to, gate.centerMeters), width: gate.width } : undefined}
                />
                {gate && (
                  <GateMarker zone={zone} position={pointAlong(s.from, s.to, gate.centerMeters)} />
                )}
              </group>
            );
          })}
          <ZoneSign zone={zone} />
          <PenCountText zone={zone} count={counts[zone.id] ?? 0} />
        </group>
      ))}
    </group>
  );
}

/** Meters-along → normalized 0–1 gate centre for a segment. */
function gateMetersToNormalized(from: FencePoint, to: FencePoint, meters: number): number {
  const len = Math.hypot(to.x - from.x, to.z - from.z);
  return Math.min(1, Math.max(0, meters / len));
}

/** World point `meters` along the from→to segment. */
function pointAlong(from: FencePoint, to: FencePoint, meters: number): FencePoint {
  const len = Math.hypot(to.x - from.x, to.z - from.z);
  const t = len === 0 ? 0 : meters / len;
  return { x: from.x + (to.x - from.x) * t, z: from.z + (to.z - from.z) * t };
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
