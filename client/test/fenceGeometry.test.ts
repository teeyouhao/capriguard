import { describe, it, expect } from "vitest";
import {
  planFenceSegment,
  railSections,
  penCorners,
  penSides,
  dedupeEdges,
  dedupePosts,
  pointKey,
  edgeKey,
  toWorldPoint,
  FenceGeometryError,
  type FencePoint,
} from "../src/three/fenceGeometry";

/**
 * Unit tests for the shared fence-layout geometry used by FenceLine
 * (outer boundary + internal pens). Rendering is verified in the browser.
 */

const P = (x: number, z: number): FencePoint => ({ x, z });

// ---------- coordinate convention ----------

describe("coordinate convention", () => {
  it("maps layout points to world XZ with Y as height", () => {
    const v = toWorldPoint(P(3, -4), 1.5);
    expect(v.x).toBe(3);
    expect(v.y).toBe(1.5);
    expect(v.z).toBe(-4);
  });

  it("rejects non-finite points", () => {
    expect(() => toWorldPoint(P(NaN, 0))).toThrow(FenceGeometryError);
    expect(() => toWorldPoint(P(0, Infinity))).toThrow(FenceGeometryError);
  });
});

// ---------- segment planning ----------

describe("planFenceSegment — horizontal line", () => {
  const plan = planFenceSegment(P(-10, 0), P(10, 0), { postSpacing: 2.5 });

  it("computes midpoint and length", () => {
    expect(plan.midpoint).toEqual({ x: 0, z: 0 });
    expect(plan.length).toBe(20);
  });

  it("aligns direction along X", () => {
    expect(plan.direction.x).toBeCloseTo(1);
    expect(plan.direction.z).toBeCloseTo(0);
  });

  it("includes both endpoint posts and none beyond", () => {
    const first = plan.postOffsets[0];
    const last = plan.postOffsets[plan.postOffsets.length - 1];
    expect(first).toBeCloseTo(-10);
    expect(last).toBeCloseTo(10);
    for (const x of plan.postOffsets) {
      expect(x).toBeGreaterThanOrEqual(-10 - 1e-9);
      expect(x).toBeLessThanOrEqual(10 + 1e-9);
    }
  });

  it("keeps post spacing approximately uniform", () => {
    for (let i = 1; i < plan.postOffsets.length; i++) {
      const gap = plan.postOffsets[i] - plan.postOffsets[i - 1];
      expect(gap).toBeGreaterThan(0);
      expect(gap).toBeLessThanOrEqual(2.5 + 1e-9);
    }
  });

  it("spans rails across the full segment", () => {
    const sections = railSections(plan);
    expect(sections).toEqual([{ x0: -10, x1: 10 }]);
  });
});

describe("planFenceSegment — vertical line", () => {
  const plan = planFenceSegment(P(0, -5), P(0, 5), { postSpacing: 2.5 });
  it("computes midpoint, length and Z direction", () => {
    expect(plan.midpoint).toEqual({ x: 0, z: 0 });
    expect(plan.length).toBe(10);
    expect(plan.direction.x).toBeCloseTo(0);
    expect(plan.direction.z).toBeCloseTo(1);
  });
});

describe("planFenceSegment — diagonal line", () => {
  const plan = planFenceSegment(P(0, 0), P(3, 4), { postSpacing: 2 });
  it("computes correct length and unit direction", () => {
    expect(plan.length).toBe(5);
    expect(plan.direction.x).toBeCloseTo(0.6);
    expect(plan.direction.z).toBeCloseTo(0.8);
  });
  it("computes the midpoint", () => {
    expect(plan.midpoint).toEqual({ x: 1.5, z: 2 });
  });
});

describe("planFenceSegment — reversed endpoints", () => {
  it("yields identical midpoint, length and post placement", () => {
    const a = planFenceSegment(P(-10, 0), P(10, 0), { postSpacing: 2.5 });
    const b = planFenceSegment(P(10, 0), P(-10, 0), { postSpacing: 2.5 });
    expect(b.midpoint).toEqual(a.midpoint);
    expect(b.length).toBe(a.length);
    expect(b.postOffsets).toEqual(a.postOffsets);
    expect(b.direction.x).toBeCloseTo(-a.direction.x);
  });
});

describe("planFenceSegment — validation", () => {
  it("rejects zero-length segments", () => {
    expect(() => planFenceSegment(P(1, 1), P(1, 1))).toThrow(FenceGeometryError);
  });
  it("rejects NaN coordinates", () => {
    expect(() => planFenceSegment(P(NaN, 0), P(1, 0))).toThrow(FenceGeometryError);
  });
  it("rejects non-positive post spacing and rail heights", () => {
    expect(() => planFenceSegment(P(0, 0), P(5, 0), { postSpacing: 0 })).toThrow(FenceGeometryError);
    expect(() => planFenceSegment(P(0, 0), P(5, 0), { railLevels: [0] })).toThrow(FenceGeometryError);
  });
});

// ---------- gates ----------

describe("gate splitting", () => {
  it("splits rails into two sections around the gate", () => {
    const plan = planFenceSegment(P(-10, 0), P(10, 0), { gate: { center: 0.5, width: 2 } });
    const sections = railSections(plan);
    expect(sections.length).toBe(2);
    expect(sections[0]).toEqual({ x0: -10, x1: -1 });
    expect(sections[1]).toEqual({ x0: 1, x1: 10 });
  });

  it("never draws a rail across the gate gap", () => {
    const plan = planFenceSegment(P(-10, 0), P(10, 0), { gate: { center: 0.3, width: 1.5 } });
    for (const s of railSections(plan)) {
      const crosses = s.x0 < plan.gate!.gapStartX && s.x1 > plan.gate!.gapEndX;
      expect(crosses).toBe(false);
    }
  });

  it("clamps a gate so it cannot extend beyond the line", () => {
    const plan = planFenceSegment(P(-10, 0), P(10, 0), { gate: { center: 1, width: 4 } });
    expect(plan.gate!.gapEndX).toBeLessThanOrEqual(10 + 1e-9);
    expect(plan.gate!.gapStartX).toBeGreaterThanOrEqual(-10 - 1e-9);
  });

  it("rejects gates wider than the segment", () => {
    expect(() => planFenceSegment(P(0, 0), P(2, 0), { gate: { center: 0.5, width: 5 } })).toThrow(FenceGeometryError);
  });

  it("rejects invalid gate centers", () => {
    expect(() => planFenceSegment(P(0, 0), P(10, 0), { gate: { center: -0.1, width: 2 } })).toThrow(FenceGeometryError);
  });

  it("handles a short remaining section without a zero-length rail", () => {
    // Gate very close to the start: left section must be dropped.
    const plan = planFenceSegment(P(0, 0), P(10, 0), { gate: { center: 0.06, width: 1.2 } });
    const sections = railSections(plan);
    for (const s of sections) expect(s.x1 - s.x0).toBeGreaterThan(0.001);
  });
});

// ---------- pen perimeters ----------

describe("pen perimeters", () => {
  const corners = penCorners({ x: 0, z: 0 }, 10, 6);

  it("orders the four corners as a closed loop", () => {
    expect(corners).toEqual([
      { x: -5, z: -3 },
      { x: 5, z: -3 },
      { x: 5, z: 3 },
      { x: -5, z: 3 },
    ]);
  });

  it("produces four sides closing back on corner 0", () => {
    const sides = penSides(corners, 1, { centerMeters: 5, width: 1.5 });
    expect(sides.length).toBe(4);
    expect(sides[3].to).toEqual(corners[0]);
    expect(sides[1].gate).toBeDefined();
    expect(sides[0].gate).toBeUndefined();
  });

  it("rejects invalid pen bounds", () => {
    expect(() => penCorners({ x: 0, z: 0 }, 0, 6)).toThrow(FenceGeometryError);
  });

  it("a closed perimeter's side endpoints all pair up exactly", () => {
    const sides = penSides(corners, 0, { centerMeters: 5, width: 1.5 });
    for (let i = 0; i < 4; i++) {
      expect(sides[i].to).toEqual(sides[(i + 1) % 4].from);
    }
  });
});

// ---------- deduplication ----------

describe("edge and post deduplication", () => {
  it("treats reversed edges as identical", () => {
    expect(edgeKey(P(0, 0), P(5, 5))).toBe(edgeKey(P(5, 5), P(0, 0)));
  });

  it("removes duplicate shared edges", () => {
    const segments = [
      { from: P(0, 0), to: P(10, 0) },
      { from: P(10, 0), to: P(10, 10) },
      { from: P(10, 0), to: P(0, 0) }, // duplicate, reversed
    ];
    expect(dedupeEdges(segments).length).toBe(2);
  });

  it("removes duplicate corner posts", () => {
    const posts = [P(1, 1), P(1, 1), P(2, 2)];
    expect(dedupePosts(posts).length).toBe(2);
  });

  it("pointKey is stable to 3 decimals", () => {
    expect(pointKey(P(1.0001, 2))).toBe(pointKey(P(1.0002, 2)));
  });
});
