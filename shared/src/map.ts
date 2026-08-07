import { ARENA } from "./constants.js";

/** Axis-aligned solid cover shared by server collision and client rendering. */
export interface MapObstacle {
  id: string;
  x: number;
  y: number;
  width: number;
  height: number;
  kind: "building" | "wall" | "pillar";
}

/** Intentional arenas: four perimeter buildings, side blocks and inner cover. */
export const MAP_OBSTACLES: readonly MapObstacle[] = [
  { id: "north-bunker", x: 860, y: 240, width: 680, height: 180, kind: "building" },
  { id: "south-bunker", x: 860, y: 1980, width: 680, height: 180, kind: "building" },
  { id: "west-block", x: 240, y: 720, width: 320, height: 520, kind: "building" },
  { id: "east-block", x: 1840, y: 720, width: 320, height: 520, kind: "building" },
  { id: "north-west-wall", x: 500, y: 420, width: 260, height: 120, kind: "wall" },
  { id: "north-east-wall", x: 1640, y: 420, width: 260, height: 120, kind: "wall" },
  { id: "south-west-wall", x: 500, y: 1860, width: 260, height: 120, kind: "wall" },
  { id: "south-east-wall", x: 1640, y: 1860, width: 260, height: 120, kind: "wall" },
  { id: "inner-west-cover", x: 820, y: 1030, width: 150, height: 340, kind: "wall" },
  { id: "inner-east-cover", x: 1430, y: 1030, width: 150, height: 340, kind: "wall" },
  { id: "north-pillar", x: 1140, y: 700, width: 120, height: 130, kind: "pillar" },
  { id: "south-pillar", x: 1140, y: 1570, width: 120, height: 130, kind: "pillar" },
];

export interface Bounds {
  width: number;
  height: number;
}

/** Circle-vs-rectangle test. Radius expands the solid for actor collision. */
export function pointInObstacle(
  x: number,
  y: number,
  radius = 0,
  obstacles: readonly MapObstacle[] = MAP_OBSTACLES,
): boolean {
  for (const obstacle of obstacles) {
    const nearestX = Math.max(obstacle.x, Math.min(x, obstacle.x + obstacle.width));
    const nearestY = Math.max(obstacle.y, Math.min(y, obstacle.y + obstacle.height));
    const dx = x - nearestX;
    const dy = y - nearestY;
    if (dx * dx + dy * dy <= radius * radius) return true;
  }
  return false;
}

/** Swept segment collision used by fast projectiles and line-of-sight checks. */
export function segmentHitsObstacle(
  ax: number,
  ay: number,
  bx: number,
  by: number,
  radius = 0,
  obstacles: readonly MapObstacle[] = MAP_OBSTACLES,
): boolean {
  for (const obstacle of obstacles) {
    if (segmentHitsRect(ax, ay, bx, by, expand(obstacle, radius))) return true;
  }
  return false;
}

/** Move a circle with axis-separated sliding along solid cover. */
export function moveClampedWithObstacles(
  pos: { x: number; y: number },
  dir: { x: number; y: number },
  speed: number,
  dt: number,
  bounds: Bounds = ARENA,
  radius: number,
  obstacles: readonly MapObstacle[] = MAP_OBSTACLES,
): { x: number; y: number } {
  let x = clamp(pos.x + dir.x * speed * dt, radius, bounds.width - radius);
  let y = clamp(pos.y, radius, bounds.height - radius);
  if (pointInObstacle(x, y, radius, obstacles)) x = pos.x;

  const nextY = clamp(pos.y + dir.y * speed * dt, radius, bounds.height - radius);
  if (!pointInObstacle(x, nextY, radius, obstacles)) y = nextY;

  return { x, y };
}

/** Deterministic random sampling for players, creeps, allies and pickups. */
export function randomMapPoint(
  rnd: () => number = Math.random,
  radius = 0,
  obstacles: readonly MapObstacle[] = MAP_OBSTACLES,
  bounds: Bounds = ARENA,
): { x: number; y: number } {
  const margin = Math.max(0, radius);
  for (let attempt = 0; attempt < 256; attempt += 1) {
    const x = margin + rnd() * Math.max(0, bounds.width - margin * 2);
    const y = margin + rnd() * Math.max(0, bounds.height - margin * 2);
    if (!pointInObstacle(x, y, radius, obstacles)) return { x, y };
  }
  // The layout deliberately leaves multiple paths; scan deterministic anchors
  // rather than returning an obstacle-overlapping corner for hostile/test RNGs.
  const anchors = [
    { x: margin, y: margin },
    { x: bounds.width - margin, y: margin },
    { x: margin, y: bounds.height - margin },
    { x: bounds.width - margin, y: bounds.height - margin },
    { x: bounds.width / 2, y: bounds.height / 2 },
  ];
  for (const anchor of anchors) {
    if (!pointInObstacle(anchor.x, anchor.y, radius, obstacles)) return anchor;
  }
  const step = Math.max(32, radius * 4);
  for (let y = margin; y <= bounds.height - margin; y += step) {
    for (let x = margin; x <= bounds.width - margin; x += step) {
      if (!pointInObstacle(x, y, radius, obstacles)) return { x, y };
    }
  }
  // A fully covered custom bounds is invalid by construction; keep the result
  // finite so callers can fail gracefully instead of receiving NaN.
  return { x: bounds.width / 2, y: bounds.height / 2 };
}

function expand(obstacle: MapObstacle, radius: number): MapObstacle {
  return {
    ...obstacle,
    x: obstacle.x - radius,
    y: obstacle.y - radius,
    width: obstacle.width + radius * 2,
    height: obstacle.height + radius * 2,
  };
}

function segmentHitsRect(
  ax: number,
  ay: number,
  bx: number,
  by: number,
  rect: MapObstacle,
): boolean {
  let tMin = 0;
  let tMax = 1;
  const dx = bx - ax;
  const dy = by - ay;
  for (const [origin, delta, min, max] of [
    [ax, dx, rect.x, rect.x + rect.width],
    [ay, dy, rect.y, rect.y + rect.height],
  ] as const) {
    if (Math.abs(delta) < 1e-9) {
      if (origin < min || origin > max) return false;
      continue;
    }
    const a = (min - origin) / delta;
    const b = (max - origin) / delta;
    const entry = Math.min(a, b);
    const exit = Math.max(a, b);
    tMin = Math.max(tMin, entry);
    tMax = Math.min(tMax, exit);
    if (tMin > tMax) return false;
  }
  return tMax >= 0 && tMin <= 1;
}

function clamp(value: number, min: number, max: number): number {
  return value < min ? min : value > max ? max : value;
}
