import type { Goat } from "../api";

/**
 * Health-zone configuration for the farm enclosure. Single source of truth:
 * fence generation, goat placement, signs, ground markers and counts all
 * derive from ZONE_DEFS. Coordinates are in farm-scene metres; the outer
 * fence is 24 × 16 (±12, ±8) — see FarmEnvironment.
 */

export type GoatZone = "healthy" | "sick" | "critical" | "outside";

export interface FarmZoneDefinition {
  id: GoatZone;
  label: string;
  center: [number, number];
  width: number;
  depth: number;
  capacity: number;
  gateSide: "north" | "south" | "east" | "west";
  /** Sign / boundary accent colour. */
  color: string;
}

/**
 * Internal pens on the west side of the (now 36×24) enclosure, gates facing
 * the central path (east), plus the fenced Healthy Herd Area covering the
 * east side. The healthy-area fence keeps the herd visually separated from
 * the pens while sharing the same fence language.
 */
export const ZONE_DEFS: FarmZoneDefinition[] = [
  {
    id: "sick",
    label: "Observation",
    center: [-11, 6.5],
    width: 9.4,
    depth: 9.6,
    capacity: 10,
    gateSide: "east",
    color: "#f5b84b",
  },
  {
    id: "critical",
    label: "Critical Isolation",
    center: [-11, -5.5],
    width: 9.4,
    depth: 9.6,
    capacity: 8,
    gateSide: "east",
    color: "#ff5d5d",
  },
  {
    id: "healthy",
    label: "Healthy Herd",
    // East half of the enclosure, inside the outer fence.
    center: [6.5, 0],
    width: 19,
    depth: 20,
    capacity: 30,
    gateSide: "west",
    color: "#1ea95f",
  },
];

/** Outer-fence half-extents (keep in sync with FarmEnvironment). */
export const OUTER_BOUNDS = { halfW: 18, halfD: 12 };

/** Health placement: presence drives "outside", health drives the pen. */
export function getGoatZone(goat: { presence_status: string; health_status: string }): GoatZone {
  if (goat.presence_status === "missing") return "outside";
  if (goat.health_status === "critical") return "critical";
  if (goat.health_status === "sick") return "sick";
  return "healthy";
}

export function zoneDefFor(zone: GoatZone): FarmZoneDefinition | null {
  return ZONE_DEFS.find((z) => z.id === zone) ?? null;
}

/** Deterministic PRNG (mulberry32) so goat positions never change on re-render. */
function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hashGoatId(goatId: string): number {
  let h = 0;
  for (let i = 0; i < goatId.length; i++) h = (Math.imul(31, h) + goatId.charCodeAt(i)) | 0;
  return Math.abs(h);
}

/**
 * Stable position for a goat within its zone. Uses a staggered grid seeded
 * by the goat id (same goat → same spot between renders, across reloads).
 * Positions avoid the fence margins and gate approach.
 */
export function getStableZonePosition(
  zone: FarmZoneDefinition,
  goatId: string,
  index: number
): [number, number, number] {
  const rnd = mulberry32(hashGoatId(goatId) + index);
  const margin = 1.1;
  const halfW = Math.max(0.5, zone.width / 2 - margin);
  const halfD = Math.max(0.5, zone.depth / 2 - margin);
  // Staggered grid: cols depend on capacity, offset alternate rows.
  const cols = Math.ceil(Math.sqrt(zone.capacity * 1.6));
  const rows = Math.ceil(zone.capacity / cols);
  const col = index % cols;
  const row = Math.floor(index / cols) % rows;
  const cellW = (halfW * 2) / Math.max(1, cols - 1 || 1);
  const cellD = (halfD * 2) / Math.max(1, rows - 1 || 1);
  const stagger = row % 2 === 1 ? cellW * 0.3 : 0;
  const gateShift = zone.gateSide === "east" ? 0.5 : 0; // keep the gate path clear
  const x = zone.center[0] - halfW + col * cellW + (rnd() - 0.5) * cellW * 0.35 + stagger + gateShift;
  const z = zone.center[1] - halfD + row * cellD + (rnd() - 0.5) * cellD * 0.35;
  return [clampToZone(x, zone.center[0], halfW), 0, clampToZone(z, zone.center[1], halfD)];
}

function clampToZone(v: number, center: number, half: number): number {
  return Math.min(center + half, Math.max(center - half, v));
}

/**
 * Natural (non-rigid) distribution for healthy goats inside the fenced
 * Healthy Herd Area. Deterministic per goat; keeps margin from the fence.
 */
export function healthyZonePosition(goatId: string, index: number, total: number): [number, number, number] {
  const rnd = mulberry32(hashGoatId(goatId) + 101);
  const def = zoneDefFor("healthy")!;
  const margin = 1.6;
  const minX = def.center[0] - def.width / 2 + margin;
  const maxX = def.center[0] + def.width / 2 - margin;
  const minZ = def.center[1] - def.depth / 2 + margin;
  const maxZ = def.center[1] + def.depth / 2 - margin;
  const cols = Math.max(5, Math.ceil(total / 4));
  const gx = index % cols;
  const gz = Math.floor(index / cols);
  const cellW = (maxX - minX) / cols;
  const cellD = (maxZ - minZ) / Math.ceil(total / cols);
  const x = minX + gx * cellW + (rnd() - 0.5) * cellW * 0.7 + cellW / 2;
  const z = minZ + gz * cellD + (rnd() - 0.5) * cellD * 0.7 + cellD / 2;
  return [
    Math.min(maxX - 0.5, Math.max(minX + 0.5, x)),
    0,
    Math.min(maxZ - 0.5, Math.max(minZ + 0.5, z)),
  ];
}
