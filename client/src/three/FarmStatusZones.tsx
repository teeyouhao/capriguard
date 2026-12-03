import { useMemo } from "react";
import * as THREE from "three";
import { Text } from "@react-three/drei";
import { ALL_ZONE_DEFS, type FarmZoneDefinition } from "./zones";
import { FenceLine } from "./FenceLine";
import { TiltBillboard } from "./TiltBillboard";
import {
  penCorners,
  penSides,
  dedupeEdges,
  type FencePoint,
} from "./fenceGeometry";

/**
 * The twin's room set: six fenced rooms with role-specific floors, gates on
 * the avenue-facing side, colour-coded signs and ward architecture
 * (maternity pavilion, fever quarantine, critical ICU huts, pasture shade
 * canopies). Shared edges render exactly once.
 */

const GATE_WIDTH = 2.6;

/** Pen door, hinged and SWUNG 90° toward the avenue — exactly as requested:
 *  the panel points TOWARD the main-gate side but turned 90° to the left of
 *  the opening. Key axis fact (matches FenceLine's quaternion convention):
 *  in this gate-local frame +Z runs ALONG the fence line and +X is
 *  PERPENDICULAR to it (across the opening). So:
 *  - posts stand at z = ±half along the fence,
 *  - the CLOSED door lies long-in-Z across the opening,
 *  - the OPEN door is that panel rotated 90° about a hinge post so it now
 *    extends along X — out toward the avenue/main-gate side. */
function GateMarker({ zone, position, from, to }: { zone: FarmZoneDefinition; position: FencePoint; from: FencePoint; to: FencePoint }) {
  const angle = Math.atan2(to.x - from.x, to.z - from.z);
  const half = GATE_WIDTH / 2;
  const doorColor = <meshStandardMaterial color="#9c7c59" roughness={0.85} />;
  const darkColor = <meshStandardMaterial color="#8a6e54" roughness={0.85} />;
  const steelColor = <meshStandardMaterial color="#1e293b" roughness={0.4} metalness={0.6} />;
  // Swing direction: hinge at the z=+half post, panel rotated -90° about the
  // hinge so it extends toward local +X (the avenue / main-gate side).
  const SWING = -Math.PI / 2;
  const HINGE_Z = half;
  return (
    <group position={[position.x, 0, position.z]} rotation={[0, angle, 0]}>
      {/* Hinge post + latch post ALONG the fence (z = ±half). */}
      {[-half, half].map((dz) => (
        <mesh key={dz} position={[0, 0.62, dz]} castShadow>
          <boxGeometry args={[0.3, 1.24, 0.3]} />
          <meshStandardMaterial color="#6e5238" roughness={0.9} />
        </mesh>
      ))}
      {/* Door hinged at the z=+half post, swung 90° out toward the avenue
          (+X). Panel is modelled in the CLOSED pose (long in Z, spanning the
          opening) inside the hinge group; the group's rotation swings it. */}
      <group position={[0, 0, HINGE_Z]} rotation={[0, SWING, 0]}>
        {/* Door panel — closed pose: long axis along Z across the opening. */}
        <mesh position={[0, 0.58, -half]} castShadow>
          <boxGeometry args={[0.22, 1.15, GATE_WIDTH - 0.3]} />
          {doorColor}
        </mesh>
        {/* Rails on the panel. */}
        {[0.88, 0.3].map((y) => (
          <mesh key={y} position={[0.14, y, -half]} castShadow>
            <boxGeometry args={[0.06, 0.13, GATE_WIDTH - 0.3]} />
            {darkColor}
          </mesh>
        ))}
        {/* Diagonal brace. */}
        <mesh position={[0.15, 0.58, -half]} rotation={[0.34, 0, 0]} castShadow>
          <boxGeometry args={[0.05, 0.1, 2.8]} />
          {darkColor}
        </mesh>
        {/* Pickets. */}
        {[-half - 0.85, -half, -half + 0.85].map((pz) => (
          <mesh key={pz} position={[0.15, 0.58, pz]} castShadow>
            <boxGeometry args={[0.06, 1.05, 0.13]} />
            {darkColor}
          </mesh>
        ))}
        {/* Hinge straps tying panel to the post. */}
        {[0.95, 0.25].map((y) => (
          <mesh key={y} position={[0, y, -0.1]} castShadow>
            <boxGeometry args={[0.3, 0.1, 0.5]} />
            {steelColor}
          </mesh>
        ))}
      </group>
      {/* Latch receiver on the opposite post. */}
      <mesh position={[0, 0.85, -half + 0.15]} castShadow>
        <boxGeometry args={[0.11, 0.11, 0.3]} />
        {steelColor}
      </mesh>
      {/* Zone-coloured lintel bridging the opening along the fence. */}
      <mesh position={[0, 1.28, 0]}>
        <boxGeometry args={[0.09, 0.09, GATE_WIDTH]} />
        <meshStandardMaterial color={zone.color} emissive={zone.color} emissiveIntensity={0.35} roughness={0.8} />
      </mesh>
    </group>
  );
}

/** Feed trough (hay) against a room wall — every room gets one. */
function FeedTrough({ position, rotationY = 0 }: { position: [number, number, number]; rotationY?: number }) {
  return (
    <group position={position} rotation={[0, rotationY, 0]}>
      {/* Trough body */}
      <mesh position={[0, 0.22, 0]} castShadow>
        <boxGeometry args={[2.4, 0.4, 0.8]} />
        <meshStandardMaterial color="#6e5238" roughness={0.9} />
      </mesh>
      {/* Inner walls (open top box) */}
      <mesh position={[0, 0.44, 0.2]} castShadow>
        <boxGeometry args={[2.3, 0.28, 0.08]} />
        <meshStandardMaterial color="#8a6a48" roughness={0.9} />
      </mesh>
      <mesh position={[0, 0.44, -0.2]} castShadow>
        <boxGeometry args={[2.3, 0.28, 0.08]} />
        <meshStandardMaterial color="#8a6a48" roughness={0.9} />
      </mesh>
      {/* Hay fill */}
      <mesh position={[0, 0.46, 0]}>
        <boxGeometry args={[2.2, 0.18, 0.55]} />
        <meshStandardMaterial color="#c2a45a" roughness={1} />
      </mesh>
      {/* Legs */}
      {[-1, 1].map((x) => (
        <mesh key={x} position={[x, 0.05, 0]}>
          <boxGeometry args={[0.15, 0.1, 0.7]} />
          <meshStandardMaterial color="#5e4430" roughness={0.9} />
        </mesh>
      ))}
    </group>
  );
}

/** Water trough against a room wall — every room gets one. */
function WaterTrough({ position, rotationY = 0 }: { position: [number, number, number]; rotationY?: number }) {
  return (
    <group position={position} rotation={[0, rotationY, 0]}>
      <mesh position={[0, 0.2, 0]} castShadow>
        <boxGeometry args={[1.6, 0.36, 0.7]} />
        <meshStandardMaterial color="#8d99a6" roughness={0.7} metalness={0.2} />
      </mesh>
      {/* Water surface */}
      <mesh position={[0, 0.39, 0]}>
        <boxGeometry args={[1.45, 0.04, 0.55]} />
        <meshStandardMaterial color="#4f8ef7" transparent opacity={0.85} roughness={0.15} metalness={0.3} />
      </mesh>
      {/* Legs */}
      {[-0.7, 0.7].map((x) => (
        <mesh key={x} position={[x, 0.05, 0]}>
          <boxGeometry args={[0.12, 0.1, 0.6]} />
          <meshStandardMaterial color="#5e4430" roughness={0.9} />
        </mesh>
      ))}
    </group>
  );
}

/** Role floor: straw (maternity), gravel (fever), slate (ICU), grass (pasture). */
function ZoneFloor({ zone }: { zone: FarmZoneDefinition }) {
  return (
    <mesh rotation={[-Math.PI / 2, 0, 0]} position={[zone.center[0], 0.018, zone.center[1]]} receiveShadow>
      <planeGeometry args={[zone.width - 0.35, zone.depth - 0.35]} />
      <meshStandardMaterial color={zone.floor} roughness={0.92} />
    </mesh>
  );
}

/** Ward markers per role: open-sided pens — NO roofs (user request), just
 *  short corner posts, a role-coloured floor tint and small props. */
function WardRoom({ zone }: { zone: FarmZoneDefinition }) {
  const timber = <meshStandardMaterial color="#7c4a2d" roughness={0.82} />;
  const isIcu = zone.label === "CRITICAL ICU";
  return (
    <group position={[zone.center[0], 0, zone.center[1]]}>
      {/* Low corner posts only — open air, goats fully visible. */}
      {[[-7, -5.2], [7, -5.2], [-7, 5.2], [7, 5.2]].map(([px, pz], i) => (
        <mesh key={i} position={[px, 0.45, pz]} castShadow>
          <boxGeometry args={[0.24, 0.9, 0.24]} />
          {timber}
        </mesh>
      ))}
      {/* Medical crate for ICU */}
      {isIcu && (
        <mesh position={[0, 0.5, 2.5]} castShadow>
          <boxGeometry args={[1.6, 1.0, 2.6]} />
          <meshStandardMaterial color="#e2e8f0" roughness={0.6} />
        </mesh>
      )}
    </group>
  );
}

/** Pasture corner posts — no canopy roof (open pasture). */
function ShadeCanopy({ zone }: { zone: FarmZoneDefinition }) {
  const dir = zone.gateSide === "east" ? -1 : 1;
  return (
    <group position={[zone.center[0] + dir * 4.5, 0, zone.center[1]]}>
      {[[-2.2, -2.2], [2.2, -2.2], [-2.2, 2.2], [2.2, 2.2]].map(([px, pz], i) => (
        <mesh key={i} position={[px, 0.45, pz]} castShadow>
          <cylinderGeometry args={[0.1, 0.12, 0.9, 8]} />
          <meshStandardMaterial color="#5c4033" roughness={0.85} />
        </mesh>
      ))}
    </group>
  );
}

/** Room sign: colour-coded plate with label + role subtitle. Follows the
 *  camera (TiltBillboard): upright facing the camera normally, lying flat
 *  and camera-aligned in God View. */
function ZoneSign({ zone }: { zone: FarmZoneDefinition }) {
  return (
    <group position={[zone.center[0], 0, zone.center[1]]}>
      <TiltBillboard height={5.0}>
        <mesh>
          <planeGeometry args={[4.4, 0.9]} />
          <meshBasicMaterial color={zone.color} transparent opacity={0.92} side={THREE.DoubleSide} />
        </mesh>
        <mesh position={[0, 0, 0.01]}>
          <planeGeometry args={[4.55, 1.05]} />
          <meshBasicMaterial color="#ffffff" transparent opacity={0.25} side={THREE.DoubleSide} />
        </mesh>
        <Text position={[0, 0.18, 0.02]} fontSize={0.34} color="#ffffff" anchorX="center" outlineWidth={0.012} outlineColor="#1e2a30" fontWeight="bold">
          {zone.label}
        </Text>
        <Text position={[0, -0.2, 0.02]} fontSize={0.17} color="#ffffff" anchorX="center">
          {zone.sub}
        </Text>
      </TiltBillboard>
    </group>
  );
}

/** All rooms: floors, fences with gates, ward/canopy architecture, signs. */
export function FarmStatusZones({ counts }: { counts: Record<string, number> }) {
  const pens = useMemo(() => {
    const perPen = ALL_ZONE_DEFS.map((zone) => {
      const corners = penCorners({ x: zone.center[0], z: zone.center[1] }, zone.width, zone.depth);
      const gateSide = zone.gateSide === "south" ? 0 : zone.gateSide === "east" ? 1 : zone.gateSide === "north" ? 2 : 3;
      return { zone, sides: penSides(corners, gateSide, { centerMeters: zone.depth / 2, width: GATE_WIDTH }) };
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
        <group key={zone.label}>
          <ZoneFloor zone={zone} />
          {sides.map((s, i) => {
            const gate = s.gate;
            return (
              <group key={i}>
                <FenceLine
                  start={s.from}
                  end={s.to}
                  postSpacing={2.4}
                  postHeight={1.15}
                  railLevels={[0.78, 0.42]}
                  gate={gate ? { center: gateMetersToNormalized(s.from, s.to, gate.centerMeters), width: gate.width } : undefined}
                />
                {gate && (
                  <GateMarker zone={zone} position={pointAlong(s.from, s.to, gate.centerMeters)} from={s.from} to={s.to} />
                )}
              </group>
            );
          })}
          {zone.label === "FEVER WARD" || zone.label === "CRITICAL ICU"
            ? <WardRoom zone={zone} />
            : <ShadeCanopy zone={zone} />}
          {/* Feed + water troughs against the back fence of EVERY room. */}
          <FeedTrough
            position={[zone.center[0], 0, zone.center[1] - zone.depth / 2 + 1.2]}
          />
          <WaterTrough
            position={[zone.center[0] + zone.width / 2 - 2.2, 0, zone.center[1] - zone.depth / 2 + 1.2]}
          />
          <ZoneSign zone={zone} />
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
