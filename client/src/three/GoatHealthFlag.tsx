import { useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { Text } from "@react-three/drei";
import { TiltBillboard } from "./TiltBillboard";

export type FlagStatus = "sick" | "critical";

/**
 * Billboard health flag above sick (amber) or critical (red) goats.
 * Shared geometry/materials per status; slow restrained pulse for critical.
 * Clicking selects the goat.
 */
export function GoatHealthFlag({ goatId, status, condition, confidence, position, highlighted, onClick }: {
  goatId: string;
  status: FlagStatus;
  condition: string;
  confidence: number | null;
  position: [number, number, number];
  highlighted?: boolean;
  onClick: () => void;
}) {
  const group = useRef<THREE.Group>(null);
  const critical = status === "critical";
  const color = critical ? "#ff5d5d" : "#f5b84b";
  const label = critical
    ? `Critical · ${conditionLabel(condition)}${confidence != null ? ` · ${Math.round(confidence * 100)}%` : ""}`
    : `${conditionLabel(condition)}${confidence != null ? ` · ${Math.round(confidence * 100)}%` : ""}`;

  useFrame(({ clock }) => {
    const g = group.current;
    if (!g) return;
    // Restrained slow pulse for critical; subtle lift for highlighted.
    const pulse = critical ? 1 + Math.sin(clock.elapsedTime * 1.6) * 0.05 : 1;
    const base = highlighted ? 1.18 : 1;
    g.scale.setScalar(base * pulse);
  });

  return (
    <group ref={group} position={position} onClick={(e) => { e.stopPropagation(); onClick(); }}>
      {/* TiltBillboard handles facing: upright facing camera normally,
          laying flat on the ground in God View (readable 2D from above). */}
      <TiltBillboard height={0.08}>
        {/* Banner plate */}
        <mesh position={[0, 0.08, 0]}>
          <planeGeometry args={[1.5, 0.44]} />
          <meshBasicMaterial color="#ffffff" transparent opacity={highlighted ? 0.95 : 0.82} side={THREE.DoubleSide} />
        </mesh>
        {/* Severity rail (non-colour cue: rail + icon + text) */}
        <mesh position={[-0.68, 0.08, 0.002]}>
          <planeGeometry args={[0.07, 0.44]} />
          <meshBasicMaterial color={color} />
        </mesh>
        {/* Icon dot: critical uses cross shape, sick uses triangle (shape ≠ colour alone) */}
        {critical ? (
          <group position={[-0.56, 0.08, 0.01]}>
            <mesh><planeGeometry args={[0.14, 0.04]} /><meshBasicMaterial color={color} /></mesh>
            <mesh rotation={[0, 0, Math.PI / 2]}><planeGeometry args={[0.14, 0.04]} /><meshBasicMaterial color={color} /></mesh>
          </group>
        ) : (
          <mesh position={[-0.56, 0.08, 0.01]} rotation={[0, 0, Math.PI]}>
            <coneGeometry args={[0.09, 0.16, 3]} />
            <meshBasicMaterial color={color} />
          </mesh>
        )}
        <Text position={[-0.42, 0.18, 0.01]} fontSize={0.14} color="#1c2733" anchorX="left" outlineWidth={0.008} outlineColor="#ffffff">
          {goatId}
        </Text>
        <Text position={[-0.42, 0.0, 0.01]} fontSize={0.11} color={color} anchorX="left" outlineWidth={0.006} outlineColor="#ffffff">
          {label}
        </Text>
      </TiltBillboard>
      {/* Pin stem only meaningful while upright; fades flat automatically
          since the banner drops to the ground. */}
      <mesh position={[0, -0.22, 0]}>
        <cylinderGeometry args={[0.012, 0.012, 0.4, 6]} />
        <meshBasicMaterial color={color} transparent opacity={0.7} />
      </mesh>
    </group>
  );
}

export function conditionLabel(c: string): string {
  switch (c) {
    case "anemia": return "Anemia risk";
    case "orf": return "Orf risk";
    case "pneumonia_risk": return "Pneumonia risk";
    case "unknown": return "Unreliable scan";
    default: return "Review";
  }
}

/** Compute flags from goat records — uses health_status + suspected_condition (never confidence alone). */
export function computeFlags(goats: Array<{
  goat_id: string;
  health_status: string;
  suspected_condition: string;
  presence_status: string;
}>) {
  return goats
    .filter((g) => g.health_status === "sick" || g.health_status === "critical")
    .map((g) => ({
      goatId: g.goat_id,
      status: (g.health_status === "critical" ? "critical" : "sick") as FlagStatus,
      condition: g.suspected_condition,
    }));
}
