import { describe, expect, it } from "vitest";
import {
  moveClampedWithObstacles,
  pointInObstacle,
  randomMapPoint,
  segmentHitsObstacle,
  type MapObstacle,
} from "@neon/shared";

const wall: MapObstacle = { id: "test-wall", x: 40, y: 40, width: 20, height: 40, kind: "wall" };
const bounds = { width: 120, height: 120 };

describe("shared arena cover collision", () => {
  it("treats actor radius as part of point collision", () => {
    expect(pointInObstacle(50, 60, 0, [wall])).toBe(true);
    expect(pointInObstacle(36, 60, 5, [wall])).toBe(true);
    expect(pointInObstacle(20, 20, 5, [wall])).toBe(false);
  });

  it("blocks projectile line of sight through cover", () => {
    expect(segmentHitsObstacle(0, 60, 100, 60, 0, [wall])).toBe(true);
    expect(segmentHitsObstacle(0, 20, 100, 20, 0, [wall])).toBe(false);
    expect(segmentHitsObstacle(0, 34, 100, 34, 7, [wall])).toBe(true);
  });

  it("slides actors along a wall instead of tunneling through it", () => {
    const next = moveClampedWithObstacles(
      { x: 20, y: 60 },
      { x: 1, y: 1 },
      100,
      0.4,
      bounds,
      5,
      [wall],
    );
    expect(next.x).toBe(20);
    expect(next.y).toBeGreaterThan(60);
    expect(pointInObstacle(next.x, next.y, 5, [wall])).toBe(false);
  });

  it("never returns an obstacle-overlapping spawn", () => {
    const spawn = randomMapPoint(() => 0.5, 5, [wall], bounds);
    expect(pointInObstacle(spawn.x, spawn.y, 5, [wall])).toBe(false);
    expect(spawn.x).toBeGreaterThanOrEqual(5);
    expect(spawn.y).toBeLessThanOrEqual(bounds.height - 5);
    const blockedAnchors: MapObstacle[] = [
      { id: "corner", x: 0, y: 0, width: 60, height: 60, kind: "building" },
      { id: "center", x: 55, y: 55, width: 20, height: 20, kind: "building" },
    ];
    const fallback = randomMapPoint(() => 0, 5, blockedAnchors, bounds);
    expect(pointInObstacle(fallback.x, fallback.y, 5, blockedAnchors)).toBe(false);
  });
});
