import { describe, expect, it } from "vitest";
import { aimEndpoint, normalizeAim } from "../../client/src/input/aim";
import { canAutoFire, gateWhileAimFrozen, mouseInput, pointInsideCanvas, screenToWorldPoint } from "../../client/src/input/mouseAim";

describe("aim helpers (mouse + touch)", () => {
  it("normaliza una dirección diagonal sin perder orientación", () => {
    const aim = normalizeAim(3, 4);
    expect(aim.x).toBeCloseTo(0.6);
    expect(aim.y).toBeCloseTo(0.8);
    expect(Math.hypot(aim.x, aim.y)).toBeCloseTo(1);
  });

  it("usa derecha como fallback para un stick en zona muerta", () => {
    expect(normalizeAim(0, 0)).toEqual({ x: 1, y: 0 });
  });

  it("calcula un endpoint estable y respeta el rango mínimo", () => {
    expect(aimEndpoint({ x: 10, y: 20 }, { x: 0, y: -2 }, 5)).toEqual({ x: 10, y: 0 });
  });

  it("gates desktop auto-fire on canvas, focus, visibility and gameplay", () => {
    const ready = {
      pointerInsideCanvas: true,
      documentFocused: true,
      pageVisible: true,
      gameplayActive: true,
    };
    expect(canAutoFire(ready)).toBe(true);
    for (const key of Object.keys(ready) as Array<keyof typeof ready>) {
      expect(canAutoFire({ ...ready, [key]: false })).toBe(false);
    }
  });

  it("hydrates a pointer already parked over the canvas after the lobby", () => {
    const rect = { left: 100, right: 900, top: 50, bottom: 650 };
    expect(pointInsideCanvas(500, 300, rect)).toBe(true);
    expect(pointInsideCanvas(99, 300, rect)).toBe(false);
    expect(pointInsideCanvas(500, 651, rect)).toBe(false);
  });

  it("keeps world-space aim continuous even when the fire gate closes", () => {
    const base = {
      pointerInsideCanvas: true,
      documentFocused: true,
      pageVisible: true,
      gameplayActive: true,
    };
    const active = mouseInput(0, 0, { x: 10, y: 20 }, { x: 13, y: 24 }, base);
    const paused = mouseInput(0, 0, { x: 10, y: 20 }, { x: 13, y: 24 }, {
      ...base,
      pointerInsideCanvas: false,
    });
    expect(active).toMatchObject({ aimX: 0.6, aimY: 0.8, firing: true });
    expect(paused).toMatchObject({ aimX: 0.6, aimY: 0.8, firing: false });
  });

  it("maps CSS-scaled screens to world coordinates across resolutions and camera offsets", () => {
    expect(screenToWorldPoint(
      { x: 640, y: 360 },
      { left: 0, top: 0, width: 1280, height: 720 },
      { width: 1280, height: 720 },
      { x: 0, y: 0, scrollX: 400, scrollY: 220, zoom: 1 },
    )).toEqual({ x: 1040, y: 580 });
    expect(screenToWorldPoint(
      { x: 195, y: 422 },
      { left: 0, top: 0, width: 390, height: 844 },
      { width: 390, height: 844 },
      { x: 0, y: 0, scrollX: 700, scrollY: 900, zoom: 0.65 },
    )).toMatchObject({ x: 1000, y: expect.closeTo(1549.230769230769, 8) });
    expect(screenToWorldPoint(
      { x: 550, y: 300 },
      { left: 50, top: 20, width: 1000, height: 560 },
      { width: 2000, height: 1120 },
      { x: 40, y: 30, scrollX: 10, scrollY: 20, zoom: 2 },
    )).toEqual({ x: 490, y: 285 });
  });

  it("keeps auto-fire alive while an upgrade card captures the pointer", () => {
    const gate = {
      pointerInsideCanvas: true,
      documentFocused: true,
      pageVisible: true,
      gameplayActive: true,
    };
    const frozen = gateWhileAimFrozen(gate, true, true);
    expect(canAutoFire(frozen)).toBe(true);
    expect(gateWhileAimFrozen(gate, true, false).pointerInsideCanvas).toBe(false);
    expect(gateWhileAimFrozen(gate, false, false)).toEqual(gate);
  });
});
