import type { InputMessage } from "@neon/shared";
import { normalizeAim } from "./aim";

/** Conditions that must all hold before a desktop pointer can auto-fire. */
export interface AutoFireGate {
  pointerInsideCanvas: boolean;
  documentFocused: boolean;
  pageVisible: boolean;
  gameplayActive: boolean;
}

export interface CanvasRect {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

export interface ScreenPoint { x: number; y: number; }

/** Camera values needed to reproduce Phaser's unrotated world transform. */
export interface CameraTransform {
  x: number;
  y: number;
  scrollX: number;
  scrollY: number;
  zoom: number;
}

/**
 * Convert a browser client-space point to the camera's world space. `viewport`
 * is the logical Phaser canvas size, while `rect` is its CSS box; separating
 * them keeps CSS scaling and device-pixel-ratio changes out of aim math.
 */
export function screenToWorldPoint(
  screen: ScreenPoint,
  rect: { left: number; top: number; width: number; height: number },
  viewport: { width: number; height: number },
  camera: CameraTransform,
): ScreenPoint {
  const scaleX = rect.width > 0 ? viewport.width / rect.width : 1;
  const scaleY = rect.height > 0 ? viewport.height / rect.height : 1;
  return {
    x: camera.scrollX + ((screen.x - rect.left) * scaleX - camera.x) / Math.max(camera.zoom, 1e-6),
    y: camera.scrollY + ((screen.y - rect.top) * scaleY - camera.y) / Math.max(camera.zoom, 1e-6),
  };
}

/** Test a client-space pointer against the live canvas rectangle. */
export function pointInsideCanvas(
  x: number,
  y: number,
  rect: CanvasRect,
): boolean {
  return (
    Number.isFinite(x) &&
    Number.isFinite(y) &&
    x >= rect.left &&
    x <= rect.right &&
    y >= rect.top &&
    y <= rect.bottom
  );
}

/** Keep the auto-fire rule pure so input regressions stay testable without Phaser. */
export function canAutoFire(gate: AutoFireGate): boolean {
  return (
    gate.pointerInsideCanvas &&
    gate.documentFocused &&
    gate.pageVisible &&
    gate.gameplayActive
  );
}

/** Keep a valid canvas gate alive while a DOM upgrade card owns the pointer. */
export function gateWhileAimFrozen(
  gate: AutoFireGate,
  frozen: boolean,
  pointerInsideAtFreeze: boolean,
): AutoFireGate {
  return frozen ? { ...gate, pointerInsideCanvas: pointerInsideAtFreeze } : gate;
}

/** Convert a world-space pointer target into the normalized gameplay contract. */
export function aimFromWorldPoint(
  self: { x: number; y: number },
  world: { x: number; y: number },
): { x: number; y: number } {
  return normalizeAim(world.x - self.x, world.y - self.y);
}

/** Compose a mouse frame: aim is continuous; firing is only the gate result. */
export function mouseInput(
  moveX: number,
  moveY: number,
  self: { x: number; y: number },
  world: { x: number; y: number },
  gate: AutoFireGate,
): InputMessage {
  const aim = aimFromWorldPoint(self, world);
  return {
    moveX,
    moveY,
    aimX: aim.x,
    aimY: aim.y,
    firing: canAutoFire(gate),
  };
}
