import { useMemo } from "react";
import * as THREE from "three";
import {
  planFenceSegment,
  railSections,
  toWorldPoint,
  type FencePoint,
  type GateSpec,
} from "./fenceGeometry";

/**
 * The one fence renderer. Every straight fence line in the farm — outer
 * boundary and internal pen sides — goes through this component, so all
 * segments share the same coordinate convention, transform math, post
 * spacing and rail heights.
 *
 * Transform: rails and posts are laid out along the group's LOCAL X axis;
 * the group itself is positioned at the segment midpoint and rotated by a
 * quaternion from +X to the segment direction. No per-mesh rotation guessing.
 */

const WOOD_POST = "#8a6a48";
const WOOD_RAIL = "#a08050";
const POST_WIDTH = 0.14;
const RAIL_THICKNESS = 0.06;

export function FenceLine({
  start,
  end,
  postSpacing = 2.5,
  postHeight = 1.1,
  railLevels,
  gate,
  railColor = WOOD_RAIL,
}: {
  start: FencePoint;
  end: FencePoint;
  postSpacing?: number;
  postHeight?: number;
  /** Rail heights in metres (Y). Defaults match the farm's look. */
  railLevels?: number[];
  gate?: GateSpec;
  railColor?: string;
}) {
  const levels = railLevels ?? [postHeight * 0.36, postHeight * 0.68];

  const plan = useMemo(
    () => planFenceSegment(start, end, { postSpacing, postHeight, railLevels: levels, gate }),
    // Layout inputs are plain numbers; recompute when any changes.
    [start.x, start.z, end.x, end.z, postSpacing, postHeight, gate?.center, gate?.width, levels.join(",")] // eslint-disable-line react-hooks/exhaustive-deps
  );

  const { position, quaternion } = useMemo(() => {
    const start3 = toWorldPoint(plan.start);
    const end3 = toWorldPoint(plan.end);
    const direction = end3.clone().sub(start3);
    const midpoint = start3.clone().add(end3).multiplyScalar(0.5);
    const quaternion = new THREE.Quaternion().setFromUnitVectors(
      new THREE.Vector3(1, 0, 0),
      direction.normalize()
    );
    return { position: midpoint, quaternion };
  }, [plan]);

  const sections = useMemo(() => railSections(plan), [plan]);

  return (
    <group position={position} quaternion={quaternion}>
      {plan.postOffsets
        // Posts never stand inside the gate opening — the GateMarker's own
        // hinge/latch posts own that span; stray fence posts mid-gap made the
        // closed gate read as open/misplaced.
        .filter((x) => !plan.gate || x <= plan.gate.gapStartX + 0.18 || x >= plan.gate.gapEndX - 0.18)
        .map((x, i) => (
          <mesh key={`p${i}`} position={[x, postHeight / 2, 0]} castShadow>
            <boxGeometry args={[POST_WIDTH, postHeight, POST_WIDTH]} />
            <meshStandardMaterial color={WOOD_POST} roughness={0.95} />
          </mesh>
        ))}
      {sections.map((s, si) => {
        const len = s.x1 - s.x0;
        const cx = (s.x0 + s.x1) / 2;
        return plan.railYs.map((y, ri) => (
          <mesh key={`r${si}-${ri}`} position={[cx, y, 0]}>
            <boxGeometry args={[len, 0.09, RAIL_THICKNESS]} />
            <meshStandardMaterial color={railColor} />
          </mesh>
        ));
      })}
    </group>
  );
}
