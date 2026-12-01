import * as THREE from "three";

/**
 * Pure fence-layout geometry. All layout math lives here (unit-tested in
 * client/test/fenceGeometry.test.ts); the FenceLine component only renders
 * what these helpers produce.
 *
 * Coordinate convention: layout points are {x, z} on the ground plane;
 * height is always Y. Nothing interprets arrays as [x, y, z] or [x, z, y].
 */

export interface FencePoint {
  x: number;
  z: number;
}

export interface GateSpec {
  /** Normalized 0–1 position of the gate centre along the line. */
  center: number;
  /** Gate opening width in metres (world units). */
  width: number;
}

export interface RailSpec {
  /** Local X = -len/2 … +len/2, at height y. */
  y: number;
  /** Rail box depth (thickness across the fence line). */
  thickness: number;
}

export interface PostSpec {
  height: number;
  width: number;
}

export interface FenceSegmentPlan {
  start: FencePoint;
  end: FencePoint;
  /** World-space midpoint of the segment. */
  midpoint: FencePoint;
  /** Segment length in metres. */
  length: number;
  /** Unit direction from start to end. */
  direction: FencePoint;
  /** Post local X offsets in [-len/2, len/2]; includes both endpoints. */
  postOffsets: number[];
  /** Rail lengths per level (equal across levels); null level => no rail. */
  railYs: number[];
  /** Gate gap in local X coordinates, when the segment has a gate. */
  gate?: { gapStartX: number; gapEndX: number; center: number; width: number };
}

export class FenceGeometryError extends Error {}

function assertFinite(name: string, v: number) {
  if (!Number.isFinite(v)) throw new FenceGeometryError(`${name} is not finite: ${v}`);
}

/** World point of a layout point at height y. */
export function toWorldPoint(point: FencePoint, y = 0): THREE.Vector3 {
  assertFinite("point.x", point.x);
  assertFinite("point.z", point.z);
  assertFinite("y", y);
  return new THREE.Vector3(point.x, y, point.z);
}

/** Canonical key for deduplicating corner posts. */
export function pointKey(point: FencePoint): string {
  return `${point.x.toFixed(3)},${point.z.toFixed(3)}`;
}

/** Canonical undirected key for deduplicating shared fence edges. */
export function edgeKey(a: FencePoint, b: FencePoint): string {
  return [pointKey(a), pointKey(b)].sort().join("|");
}

/**
 * Plan one straight fence line from start to end.
 *
 * - Posts are evenly spaced (ceil(len/spacing) intervals) and always include
 *   both endpoint posts; none fall outside the segment.
 * - Rails span the full segment. If a gate is given, the rail is split into
 *   the two sections around the gap (never drawn across the gate); the gate
 *   is clamped so the gap stays within the line.
 * - Reversed start/end produce the same geometry (direction-independent
 *   placement; only `direction` flips, which the renderer handles via
 *   quaternion).
 */
export function planFenceSegment(
  start: FencePoint,
  end: FencePoint,
  opts: {
    postSpacing?: number;
    postHeight?: number;
    railLevels?: number[];
    gate?: GateSpec;
  } = {}
): FenceSegmentPlan {
  const postSpacing = opts.postSpacing ?? 2.5;
  const postHeight = opts.postHeight;
  const railLevels = opts.railLevels ?? [0.4, 0.75];
  if (postSpacing <= 0) throw new FenceGeometryError("postSpacing must be positive");
  if (postHeight !== undefined && postHeight <= 0) throw new FenceGeometryError("postHeight must be positive");
  for (const y of railLevels) {
    if (y <= 0) throw new FenceGeometryError("rail levels must be positive (rails must not lie on the ground)");
  }

  assertFinite("start.x", start.x);
  assertFinite("start.z", start.z);
  assertFinite("end.x", end.x);
  assertFinite("end.z", end.z);

  const dx = end.x - start.x;
  const dz = end.z - start.z;
  const length = Math.hypot(dx, dz);
  if (!Number.isFinite(length) || length < 0.001) {
    throw new FenceGeometryError(`degenerate fence segment (length ${length})`);
  }

  // Posts: include both endpoints, uniformly spaced, none beyond the end.
  const intervals = Math.max(1, Math.ceil(length / postSpacing));
  const postOffsets: number[] = [];
  for (let i = 0; i <= intervals; i++) {
    postOffsets.push(-length / 2 + (i / intervals) * length);
  }

  let gate: FenceSegmentPlan["gate"];
  if (opts.gate) {
    const { center, width } = opts.gate;
    if (!Number.isFinite(center) || center < 0 || center > 1) {
      throw new FenceGeometryError(`gate center must be in [0,1], got ${center}`);
    }
    if (!Number.isFinite(width) || width <= 0) {
      throw new FenceGeometryError(`gate width must be positive, got ${width}`);
    }
    if (width >= length) {
      throw new FenceGeometryError(`gate width ${width} exceeds segment length ${length}`);
    }
    // Clamp so the gap can never extend beyond the line. Local X runs
    // from -len/2 (start) to +len/2 (end).
    const half = width / 2;
    const localMid = center * length - length / 2;
    const clampedMid = Math.min(length / 2 - half, Math.max(-length / 2 + half, localMid));
    const gapStartX = clampedMid - half;
    const gapEndX = clampedMid + half;
    gate = { gapStartX, gapEndX, center: clampedMid / length, width };
  }

  return {
    start,
    end,
    midpoint: { x: (start.x + end.x) / 2, z: (start.z + end.z) / 2 },
    length,
    direction: { x: dx / length, z: dz / length },
    postOffsets,
    railYs: [...railLevels],
    gate,
  };
}

/**
 * Rail sections in local X, accounting for the gate gap. Each section is
 * [x0, x1]; rails never span the gate. Without a gate this is one full span.
 */
export function railSections(plan: FenceSegmentPlan): Array<{ x0: number; x1: number }> {
  if (!plan.gate) return [{ x0: -plan.length / 2, x1: plan.length / 2 }];
  const sections: Array<{ x0: number; x1: number }> = [];
  const { gapStartX, gapEndX } = plan.gate;
  const lo = -plan.length / 2;
  const hi = plan.length / 2;
  if (gapStartX - lo > 0.001) sections.push({ x0: lo, x1: gapStartX });
  if (hi - gapEndX > 0.001) sections.push({ x0: gapEndX, x1: hi });
  return sections;
}

/** Ordered corners of a rectangular pen perimeter (closed loop order). */
export function penCorners(center: FencePoint, width: number, depth: number): FencePoint[] {
  if (!(width > 0) || !(depth > 0)) throw new FenceGeometryError("pen width/depth must be positive");
  const minX = center.x - width / 2, maxX = center.x + width / 2;
  const minZ = center.z - depth / 2, maxZ = center.z + depth / 2;
  if (!(minX < maxX) || !(minZ < maxZ)) throw new FenceGeometryError("invalid pen bounds");
  return [
    { x: minX, z: minZ },
    { x: maxX, z: minZ },
    { x: maxX, z: maxZ },
    { x: minX, z: maxZ },
  ];
}

export interface PenSideSpec {
  from: FencePoint;
  to: FencePoint;
  /** Gate on this side, centre given in metres from `from`. */
  gate?: { centerMeters: number; width: number };
}

/** Build the four closed sides of a rectangular pen from its corners. */
export function penSides(corners: FencePoint[], gateSide: number, gate: { centerMeters: number; width: number }): PenSideSpec[] {
  if (corners.length !== 4) throw new FenceGeometryError("pen needs exactly 4 corners");
  const sides: PenSideSpec[] = [];
  for (let i = 0; i < 4; i++) {
    sides.push({
      from: corners[i],
      to: corners[(i + 1) % 4],
      ...(i === gateSide ? { gate } : {}),
    });
  }
  return sides;
}

/**
 * Deduplicate a list of fence segments by undirected edge key so shared
 * pen edges render exactly once. Later duplicates win (they are identical).
 */
export function dedupeEdges<T extends { from: FencePoint; to: FencePoint }>(segments: T[]): T[] {
  const seen = new Set<string>();
  const out: T[] = [];
  for (const s of segments) {
    const key = edgeKey(s.from, s.to);
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(s);
  }
  return out;
}

/** Deduplicate corner posts by canonical point key. */
export function dedupePosts(posts: FencePoint[]): FencePoint[] {
  const seen = new Set<string>();
  const out: FencePoint[] = [];
  for (const p of posts) {
    const key = pointKey(p);
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(p);
  }
  return out;
}
