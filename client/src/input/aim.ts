/**
 * Utilidades puras de apuntado compartidas por mouse y touch. Mantenerlas sin
 * Phaser permite probar la geometría en Node y evita divergencias entre los
 * dos esquemas de control.
 */

export interface AimVector {
  x: number;
  y: number;
}

/** Normaliza una dirección; un vector casi nulo mira a la derecha por defecto. */
export function normalizeAim(x: number, y: number): AimVector {
  const len = Math.hypot(x, y);
  if (!Number.isFinite(len) || len < 0.0001) return { x: 1, y: 0 };
  return { x: x / len, y: y / len };
}

/** Calcula el punto de guía de una retícula a distancia finita. */
export function aimEndpoint(
  origin: { x: number; y: number },
  direction: AimVector,
  range: number
): { x: number; y: number } {
  const d = normalizeAim(direction.x, direction.y);
  const distance = Number.isFinite(range) ? Math.max(20, range) : 20;
  return { x: origin.x + d.x * distance, y: origin.y + d.y * distance };
}
