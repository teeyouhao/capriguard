import type { Goat } from "../api";

/**
 * Zone configuration for the farm enclosure: FOUR healthy breed paddocks
 * (Pad A Jamnapari, Pad B Blackberry, Pad C hybrids, Pad D extension) plus
 * a Fever ward and a Critical ICU — in a 2×3 grid either side of a central
 * service avenue. Single source of truth: fence generation, goat placement,
 * signs, ground markers and counts all derive from ZONE_DEFS.
 */

export type GoatZone = "healthy" | "sick" | "critical" | "outside";

export interface FarmZoneDefinition {
  id: GoatZone;
  label: string;
  /** Subtitle shown on the sign (twin's room role). */
  sub: string;
  center: [number, number];
  width: number;
  depth: number;
  capacity: number;
  gateSide: "north" | "south" | "east" | "west";
  /** Sign / boundary accent colour. */
  color: string;
  /** Floor colour per role (twin's role-specific flooring). */
  floor: string;
}

/**
 * Room layout (user spec): FOUR healthy paddocks + 1 Fever ward + 1 Critical
 * ICU — no maternity ward. 2×3 grid either side of the central avenue.
 */
export const ZONE_DEFS: FarmZoneDefinition[] = [
  {
    id: "healthy",
    label: "PADDOCK A",
    sub: "Jamnapari Pasture",
    center: [-15.5, -14.5],
    width: 16.5,
    depth: 12.0,
    capacity: 12,
    gateSide: "east",
    color: "#10b981",
    floor: "#679a5f",
  },
  {
    id: "healthy",
    label: "PADDOCK B",
    sub: "Blackberry Prime",
    center: [-15.5, 0],
    width: 16.5,
    depth: 12.0,
    capacity: 12,
    gateSide: "east",
    color: "#0d9488",
    floor: "#5d8f57",
  },
  {
    id: "healthy",
    label: "PADDOCK C",
    sub: "F1 Hybrid Grow-Out",
    center: [15.5, -14.5],
    width: 16.5,
    depth: 12.0,
    capacity: 12,
    gateSide: "west",
    color: "#14b8a6",
    floor: "#679a5f",
  },
  {
    id: "healthy",
    label: "PADDOCK D",
    sub: "Grow-Out Extension",
    center: [-15.5, 14.5],
    width: 16.5,
    depth: 12.0,
    capacity: 12,
    gateSide: "east",
    color: "#22c55e",
    floor: "#679a5f",
  },
  {
    id: "sick",
    label: "FEVER WARD",
    sub: "Mild Pyrexia Room",
    center: [15.5, 0],
    width: 16.5,
    depth: 12.0,
    capacity: 8,
    gateSide: "west",
    color: "#f59e0b",
    floor: "#7a7062",
  },
  {
    id: "critical",
    label: "CRITICAL ICU",
    sub: "Biosecurity Isolation",
    center: [15.5, 14.5],
    width: 16.5,
    depth: 12.0,
    capacity: 8,
    gateSide: "west",
    color: "#ef4444",
    floor: "#475569",
  },
];

/** Central grazing yard: the open strip between the pen columns that the
 *  service avenue runs through. Unfenced — goats graze here freely. */
export const CENTRAL_YARD: FarmZoneDefinition = {
  id: "healthy",
  label: "CENTRAL YARD",
  sub: "Open Grazing",
  center: [0, 0],
  width: 20,
  depth: 44,
  capacity: 14,
  gateSide: "west",
  color: "#84cc16",
  floor: "#679a5f",
};

/** All rooms: 4 healthy paddocks + fever + ICU. */
export const ALL_ZONE_DEFS: FarmZoneDefinition[] = ZONE_DEFS;

/** Outer-fence half-extents (keep in sync with FarmEnvironment). */
export const OUTER_BOUNDS = { halfW: 26.5, halfD: 23.5 };

/** Health placement: presence drives "outside", health drives the pen. */
export function getGoatZone(goat: { presence_status: string; health_status: string }): GoatZone {
  if (goat.presence_status === "missing") return "outside";
  if (goat.health_status === "critical") return "critical";
  if (goat.health_status === "sick") return "sick";
  return "healthy";
}

/** Room defs matching a health zone (sick has two rooms). */
export function zoneDefsFor(zone: GoatZone): FarmZoneDefinition[] {
  return ALL_ZONE_DEFS.filter((z) => z.id === zone);
}

export function zoneDefFor(zone: GoatZone): FarmZoneDefinition | null {
  return zoneDefsFor(zone)[0] ?? null;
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
 * Stable position for a goat within its room. Uses a staggered grid seeded
 * by the goat id (same goat → same spot between renders, across reloads).
 * Positions avoid the fence margins and gate approach.
 */
export function getStableZonePosition(
  zone: FarmZoneDefinition,
  goatId: string,
  index: number
): [number, number, number] {
  const rnd = mulberry32(hashGoatId(goatId) + index);
  // Placement margin matches the wander margin: the goat's whole body stays
  // inside the room even standing still at the innermost grid cell.
  const margin = 2.2;
  const halfW = Math.max(0.5, zone.width / 2 - margin);
  const halfD = Math.max(0.5, zone.depth / 2 - margin);
  const cols = Math.ceil(Math.sqrt(zone.capacity * 1.6));
  const rows = Math.ceil(zone.capacity / cols);
  const col = index % cols;
  const row = Math.floor(index / cols) % rows;
  const cellW = (halfW * 2) / Math.max(1, cols - 1 || 1);
  const cellD = (halfD * 2) / Math.max(1, rows - 1 || 1);
  const stagger = row % 2 === 1 ? cellW * 0.3 : 0;
  const gateShift = zone.gateSide === "east" ? 0.5 : 0;
  const x = zone.center[0] - halfW + col * cellW + (rnd() - 0.5) * cellW * 0.35 + stagger + gateShift;
  const z = zone.center[1] - halfD + row * cellD + (rnd() - 0.5) * cellD * 0.35;
  return [clampToZone(x, zone.center[0], halfW), 0, clampToZone(z, zone.center[1], halfD)];
}

function clampToZone(v: number, center: number, half: number): number {
  return Math.min(center + half, Math.max(center - half, v));
}

/**
 * Breed-aware paddock routing with overflow spreading: Pad A = Jamnapari,
 * Pad B = Blackberry/dark line, Pad C = mixes. When a breed's home paddock
 * fills past half of double-capacity (i.e. more than half the healthy herd
 * would crowd one room), the extra goats spread to the empty Pad D so the
 * four healthy rooms are used evenly — a mixed herd occupies D.
 */
export function pastureRoomForBreed(breed: string | undefined, goatId: string): FarmZoneDefinition {
  const b = (breed ?? "").toLowerCase();
  const rooms = [ZONE_DEFS[0], ZONE_DEFS[1], ZONE_DEFS[2], ZONE_DEFS[3]];
  // Home paddock by breed.
  let home: FarmZoneDefinition;
  if (b.includes("jamnapari") && !b.includes("mix") && !b.includes("boer")) home = rooms[0];
  else if (b.includes("jamnapari")) home = b.includes("boer") ? rooms[2] : rooms[0];
  else if (b.includes("boer") || b.includes("blackberry") || b.includes("katjang") || b.includes("kacang")) home = b.includes("mix") ? rooms[2] : rooms[1];
  else home = rooms[2];
  // Stable spread: ~1/2 stay in their breed paddock, ~1/2 mix in Pad D.
  // All healthy goats are ALWAYS in a fenced room — never the open avenue.
  const slot = hashGoatId(goatId) % 2;
  if (slot === 0) return home;
  return rooms[3];
}

/**
 * The specific room a goat is penned in (for wander clamping): healthy goats
 * by breed paddock; sick in Fever; critical in ICU; missing outside only.
 */
export function penRoomForGoat(goat: { goat_id: string; presence_status: string; health_status: string; breed?: string }): FarmZoneDefinition | null {
  const zone = getGoatZone(goat);
  if (zone === "outside") return null;
  if (zone === "critical") return zoneDefsFor("critical")[0] ?? null;
  if (zone === "sick") return zoneDefsFor("sick")[0] ?? null;
  return pastureRoomForBreed(goat.breed, goat.goat_id);
}

/** Walkable XZ bounds of a goat's OWN pen. The margin keeps the goat's
 *  CENTER at least 2.2m from the fence so its whole body (barrel+rump+chest
 *  ≈ 0.95m radius with breed scale, plus head/neck) stays fully inside the
 *  room at all times — no nose or tail ever crosses the fence. */
export function penBounds(goat: { goat_id: string; presence_status: string; health_status: string; breed?: string }): { minX: number; maxX: number; minZ: number; maxZ: number } | null {
  const room = penRoomForGoat(goat);
  if (!room) return null;
  const margin = 2.2;
  return {
    minX: room.center[0] - room.width / 2 + margin,
    maxX: room.center[0] + room.width / 2 - margin,
    minZ: room.center[1] - room.depth / 2 + margin,
    maxZ: room.center[1] + room.depth / 2 - margin,
  };
}

/**
 * Stable position for a healthy goat inside its BREED paddock.
 */
export function healthyZonePosition(goatId: string, index: number, total: number, breed?: string): [number, number, number] {
  const room = pastureRoomForBreed(breed, goatId);
  const roomIndex = hashGoatId(goatId) % room.capacity;
  return getStableZonePosition(room, goatId, roomIndex);
}
