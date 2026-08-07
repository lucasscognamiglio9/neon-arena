/** Phaser-free danger-zone contract used by the map renderer and Atlas tests. */

export const HAZARD_COLORS = {
  border: 0xff2e88,
  warning: 0xff3b30,
  exterior: 0x12121f,
  chevron: 0xff9500,
} as const;

export interface HazardVisualState {
  readonly radius: number;
  readonly severity: number;
  readonly pulse: number;
  readonly outsidePattern: "diagonal-chevrons";
}

export function hazardVisualState(radius: number, maxRadius: number, timeMs = 0): HazardVisualState {
  const clampedMax = Math.max(1, maxRadius);
  const normalized = Math.max(0, Math.min(1, radius / clampedMax));
  return {
    radius: Math.max(0, radius),
    severity: 1 - normalized,
    pulse: 0.5 + 0.5 * Math.sin(timeMs * 0.006),
    outsidePattern: "diagonal-chevrons",
  };
}

