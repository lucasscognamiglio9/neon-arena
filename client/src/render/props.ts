import Phaser from "phaser";
import { ARENA, MAP_OBSTACLES } from "@neon/shared";
import {
  PROP_COVER_FOOTPRINTS,
  propVisualKindForObstacle,
  type PropVisualKind,
} from "./propVisuals";

// Objetos decorativos neon ESTÁTICOS distribuidos por la arena: contenedores,
// cristales, pilares, baldosas agrietadas, rejillas y conductos. Puro adorno de
// fondo — sin colisión ni gameplay. Dan vida, escala y textura al escenario sin
// tapar la acción.
//
// Eficiencia: todo se dibuja UNA sola vez al construir (dos capas Graphics: un
// "glow" grueso difuso y un "core" nítido encima). No hay trabajo por frame; lo
// único "vivo" es un pulso de alpha compartido vía un par de tweens yoyo sobre
// las capas (costo despreciable).
//
// Layout determinista: patrón por grilla con jitter pseudo-aleatorio de seed fija
// (LCG propio, NO Math.random) para que la distribución sea estable entre cargas.

// Depth por debajo de las entidades (~0) y por encima del fondo de zonas (-500)
// y de las grietas de floorBreak (-400). Los props viven en -300.
const DEPTH = -300;

// Paleta de adorno (subconjunto frío/neutro de la paleta del juego para no
// confundirse con entidades: verde=self, rosa=peligro se evitan).
const PROP_COLORS = [0x18e0ff, 0xb066ff, 0xff8a3d, 0x2bd49a, 0xfff066];

// Cover uses a restrained marble ramp; neon only kisses edges/runes. This is
// deliberately different from the bright card-like decorative props.
const STONE_SHADOW = 0x20283a;
const STONE_DEEP = 0x2b3448;
const STONE_MID = 0x59657b;
const STONE_TOP = 0x8d98a8;
const FLOOR_SHADOW = 0x080b14;

function shade(color: number, factor: number): number {
  const r = Math.min(255, Math.max(0, Math.round(((color >> 16) & 0xff) * factor)));
  const g = Math.min(255, Math.max(0, Math.round(((color >> 8) & 0xff) * factor)));
  const b = Math.min(255, Math.max(0, Math.round((color & 0xff) * factor)));
  return (r << 16) | (g << 8) | b;
}

export { PROP_COVER_FOOTPRINTS, propVisualKindForObstacle } from "./propVisuals";
export type { PropVisualKind, PropCoverFootprint } from "./propVisuals";

export interface PropsOptions {
  /** Reproducible decorative seed; gameplay uses the default stable layout. */
  readonly seed?: number;
  /** Render one large, centered prop for an Atlas cover card. */
  readonly only?: PropVisualKind;
  /** Include shared map rectangles; false by default when a scene owns a map layer. */
  readonly includeMapCover?: boolean;
}

// Generador congruente lineal: aleatoriedad reproducible con seed fija.
function makeRng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 0xffffffff;
  };
}

export class Props {
  private readonly objects: Phaser.GameObjects.GameObject[] = [];
  private readonly tweens: Phaser.Tweens.Tween[] = [];

  constructor(private readonly scene: Phaser.Scene, options: PropsOptions = {}) {
    const rng = makeRng(options.seed ?? 0x9e3779b1); // seed fija → layout estable

    // Dos capas con ADD: el "glow" es trazo grueso y alpha bajo (halo difuso que
    // se lee a cualquier distancia); el "core" es trazo fino y alpha alto (define
    // la silueta nítida). Juntas dan un objeto neon legible incluso con zoom-out.
    const glow = scene.add.graphics().setDepth(DEPTH).setBlendMode(Phaser.BlendModes.ADD);
    const core = scene.add.graphics().setDepth(DEPTH + 1).setBlendMode(Phaser.BlendModes.ADD);
    this.objects.push(glow, core);

    if (options.only) {
      this.drawShowcase(glow, core, options.only);
    } else {
      // ArenaScene has a dedicated map-cover layer; Atlas opts in explicitly
      // for `env-map`/`env-props` to avoid drawing the same rectangles twice.
      if (options.includeMapCover === true) this.drawMapCover(glow, core);

      const cx = ARENA.width / 2;
      const cy = ARENA.height / 2;
      // Radio del centro a dejar despejado (la pelea más caliente pasa acá).
      const clearR = Math.min(ARENA.width, ARENA.height) * 0.16;

      // Grilla de celdas con un prop por celda y jitter dentro de la celda.
      const cells = 7; // 7x7 candidatos, descartando los del centro
      const cellW = ARENA.width / cells;
      const cellH = ARENA.height / cells;

      for (let gx = 0; gx < cells; gx++) {
        for (let gy = 0; gy < cells; gy++) {
          // Pocos huecos: queremos que el mundo se sienta poblado.
          if (rng() < 0.16) continue;

          const x = (gx + 0.2 + rng() * 0.6) * cellW;
          const y = (gy + 0.2 + rng() * 0.6) * cellH;

          // No poner nada en el centro exacto (no tapar la jugabilidad).
          if (Math.hypot(x - cx, y - cy) < clearR) continue;

          const color = PROP_COLORS[Math.floor(rng() * PROP_COLORS.length)];
          const kind = Math.floor(rng() * 6);
          const rot = rng() * Math.PI * 2;
          const sz = 16 + rng() * 22;

          switch (kind) {
            case 0:
              this.drawCrate(glow, core, x, y, sz, color, rot);
              break;
            case 1:
              this.drawCrystal(glow, core, x, y, sz, color, rot);
              break;
            case 2:
              this.drawPillar(glow, core, x, y, sz, color);
              break;
            case 3:
              this.drawGrate(glow, core, x, y, sz, color, rot);
              break;
            case 4:
              this.drawConduit(glow, core, x, y, sz, color, rot);
              break;
            default:
              this.drawCrackedTile(glow, core, x, y, sz, color, rng);
              break;
          }
        }
      }
    }

    // Pulso de alpha compartido: respiración del set entero. El core respira más
    // fuerte (define presencia), el glow más sutil y desfasado (halo vivo). Dos
    // tweens sobre dos targets = costo despreciable.
    core.setAlpha(0.9);
    glow.setAlpha(0.42);
    this.tweens.push(
      scene.tweens.add({
        targets: core,
        alpha: { from: 0.78, to: 1 },
        duration: 2200,
        ease: "Sine.easeInOut",
        yoyo: true,
        repeat: -1,
      }),
      scene.tweens.add({
        targets: glow,
        alpha: { from: 0.3, to: 0.55 },
        duration: 2600,
        ease: "Sine.easeInOut",
        yoyo: true,
        repeat: -1,
        delay: 400,
      }),
    );
  }

  // Helper: rota un offset (dx,dy) alrededor de (x,y).
  private static rotor(x: number, y: number, rot: number) {
    const cos = Math.cos(rot);
    const sin = Math.sin(rot);
    return (dx: number, dy: number) => ({
      x: x + dx * cos - dy * sin,
      y: y + dx * sin + dy * cos,
    });
  }

  /** Draw the authoritative shared obstacle rectangles as readable Greek cover. */
  private drawMapCover(
    glow: Phaser.GameObjects.Graphics,
    core: Phaser.GameObjects.Graphics,
  ): void {
    for (const obstacle of MAP_OBSTACLES) {
      const x = obstacle.x + obstacle.width / 2;
      const y = obstacle.y + obstacle.height / 2;
      const color = obstacle.kind === "pillar" ? 0xfff066 : obstacle.kind === "building" ? 0x6b7a94 : 0x18e0ff;
      const kind = propVisualKindForObstacle(obstacle);
      if (kind === "column") {
        this.drawPillar(glow, core, x, y, Math.min(obstacle.width, obstacle.height) * 0.84, color);
      } else if (kind === "ruin") {
        this.drawRuin(glow, core, x, y, obstacle.width, obstacle.height, color);
      } else {
        this.drawWall(glow, core, x, y, obstacle.width, obstacle.height, color);
      }
    }
  }

  /** Centered single-prop cards keep Atlas cover entries inspectable. */
  private drawShowcase(
    glow: Phaser.GameObjects.Graphics,
    core: Phaser.GameObjects.Graphics,
    kind: PropVisualKind,
  ): void {
    const x = ARENA.width / 2;
    const y = ARENA.height / 2;
    switch (kind) {
      case "column": this.drawPillar(glow, core, x, y, 120, 0xfff066); break;
      case "ruin": this.drawRuin(glow, core, x, y, 360, 180, 0x6b7a94); break;
      case "wall": this.drawWall(glow, core, x, y, 300, 92, 0x18e0ff); break;
      case "statue": this.drawStatue(glow, core, x, y, 110, 0xb066ff); break;
      case "altar": this.drawAltar(glow, core, x, y, 150, 0xfff066); break;
      case "barricade": this.drawBarricade(glow, core, x, y, 220, 76, 0xff8a3d); break;
    }
  }

  private drawRuin(
    glow: Phaser.GameObjects.Graphics,
    core: Phaser.GameObjects.Graphics,
    x: number,
    y: number,
    width: number,
    height: number,
    color: number,
  ): void {
    const left = x - width / 2;
    const top = y - height / 2;
    const depth = Math.min(28, Math.max(14, height * 0.2));
    const cap = Math.min(18, Math.max(8, height * 0.11));
    const topFace = [
      { x: left + cap, y: top },
      { x: left + width - cap, y: top },
      { x: left + width, y: top + depth },
      { x: left, y: top + depth },
    ];
    const frontFace = [
      { x: left, y: top + depth },
      { x: left + width, y: top + depth },
      { x: left + width, y: top + height },
      { x: left, y: top + height },
    ];
    // A low contact shadow anchors the mass to the plaza; no rectangle outline
    // is drawn, so the footprint cannot read as a UI card.
    core.fillStyle(FLOOR_SHADOW, 0.6);
    core.fillEllipse(x + width * 0.08, top + height + depth * 0.42, width * 1.08, Math.max(18, depth * 1.5));
    core.fillStyle(shade(color, 0.58), 0.98);
    core.fillPoints(frontFace, true);
    core.fillStyle(shade(color, 1.03), 0.98);
    core.fillPoints(topFace, true);
    // A broken capstone course makes the upper silhouette read as masonry.
    const blocks = Math.max(3, Math.floor(width / 72));
    for (let i = 0; i < blocks; i += 1) {
      const bx = left + i * (width / blocks);
      const bw = width / blocks - 5;
      core.fillStyle(i % 3 === 1 ? shade(color, 0.8) : STONE_TOP, 0.95);
      core.fillRect(bx + 2, top - (i % 3 === 1 ? 0 : 5), bw, cap * 0.55);
    }
    // Running-bond courses and a few large diagonal settling cracks.
    const courses = Math.max(2, Math.floor(height / 52));
    core.lineStyle(2, shade(color, 0.38), 0.8);
    for (let row = 1; row < courses; row += 1) {
      const sy = top + depth + row * ((height - depth) / courses);
      core.lineBetween(left + 4, sy, left + width - 4, sy);
      const offset = row % 2 === 0 ? width * 0.25 : width * 0.5;
      for (let col = offset; col < width; col += width / 3) {
        core.lineBetween(left + col, sy, left + col, sy + (height - depth) / courses);
      }
    }
    core.lineStyle(2, STONE_DEEP, 0.9);
    core.beginPath();
    core.moveTo(left + width * 0.74, top + depth + height * 0.06);
    core.lineTo(left + width * 0.7, top + depth + height * 0.18);
    core.lineTo(left + width * 0.75, top + depth + height * 0.27);
    core.lineTo(left + width * 0.68, top + depth + height * 0.38);
    core.strokePath();
    core.beginPath();
    core.moveTo(left + width * 0.18, top + depth + height * 0.5);
    core.lineTo(left + width * 0.24, top + depth + height * 0.61);
    core.lineTo(left + width * 0.2, top + depth + height * 0.72);
    core.strokePath();
    // A small doorway/temple recess gives the bunker a ruin identity without
    // changing its collision rectangle.
    core.fillStyle(STONE_SHADOW, 0.9);
    core.fillRect(x - width * 0.11, top + depth + height * 0.31, width * 0.22, height * 0.69);
    core.fillStyle(STONE_MID, 0.8);
    core.fillRect(x - width * 0.11, top + depth + height * 0.31, width * 0.22, 4);
    // Rubble is clustered at one broken end, not scattered as floating icons.
    for (let i = 0; i < 4; i += 1) {
      const rx = left + width * (0.76 + i * 0.045);
      const ry = top + height + depth * 0.25 - (i % 2) * 6;
      core.fillStyle(i % 2 ? STONE_MID : STONE_TOP, 0.9);
      core.fillTriangle(rx - 9, ry + 5, rx + 7, ry + 4, rx + 2, ry - 7);
    }
    // Only a broken highlight on the upper-left edge — never a full neon frame.
    glow.lineStyle(4, shade(color, 1.2), 0.16);
    glow.lineBetween(left + cap, top, left + width * 0.42, top);
    glow.lineBetween(left, top + depth, left, top + height * 0.42);
  }

  private drawWall(
    glow: Phaser.GameObjects.Graphics,
    core: Phaser.GameObjects.Graphics,
    x: number,
    y: number,
    width: number,
    height: number,
    color: number,
  ): void {
    const left = x - width / 2;
    const top = y - height / 2;
    const depth = Math.min(20, Math.max(10, height * 0.32));
    const topFace = [
      { x: left + 8, y: top },
      { x: left + width - 8, y: top },
      { x: left + width, y: top + depth },
      { x: left, y: top + depth },
    ];
    const frontFace = [
      { x: left, y: top + depth },
      { x: left + width, y: top + depth },
      { x: left + width - 4, y: top + height },
      { x: left + 4, y: top + height },
    ];
    core.fillStyle(FLOOR_SHADOW, 0.58);
    core.fillEllipse(x + width * 0.08, top + height + depth * 0.4, width * 1.06, Math.max(12, depth * 1.35));
    core.fillStyle(shade(color, 0.52), 0.98);
    core.fillPoints(frontFace, true);
    core.fillStyle(shade(color, 1.04), 0.98);
    core.fillPoints(topFace, true);
    // Capstones are chunky and slightly irregular instead of one glowing frame.
    const blocks = Math.max(3, Math.floor(width / 58));
    for (let i = 0; i < blocks; i += 1) {
      const bx = left + i * (width / blocks);
      const bw = width / blocks - 4;
      core.fillStyle(i % 2 ? STONE_TOP : shade(color, 1.12), 0.96);
      core.fillRect(bx + 2, top - (i % 3 === 0 ? 4 : 1), bw, Math.max(7, depth * 0.52));
    }
    const courses = Math.max(2, Math.floor(height / 32));
    core.lineStyle(1.5, shade(color, 0.34), 0.9);
    for (let row = 1; row < courses; row += 1) {
      const sy = top + depth + row * ((height - depth) / courses);
      core.lineBetween(left + 4, sy, left + width - 5, sy);
      const offset = row % 2 ? width * 0.2 : width * 0.48;
      for (let col = offset; col < width; col += width / 3.1) {
        core.lineBetween(left + col, sy, left + col, sy + (height - depth) / courses);
      }
    }
    // Two deliberate cracks and chipped end blocks communicate stone failure.
    core.lineStyle(2, STONE_DEEP, 0.9);
    core.beginPath();
    core.moveTo(left + width * 0.31, top + depth + height * 0.08);
    core.lineTo(left + width * 0.27, top + depth + height * 0.24);
    core.lineTo(left + width * 0.34, top + depth + height * 0.34);
    core.strokePath();
    core.beginPath();
    core.moveTo(left + width * 0.82, top + depth + height * 0.42);
    core.lineTo(left + width * 0.77, top + depth + height * 0.58);
    core.lineTo(left + width * 0.84, top + depth + height * 0.72);
    core.strokePath();
    core.fillStyle(STONE_SHADOW, 0.7);
    core.fillTriangle(left + width - 8, top + depth, left + width + 5, top + depth + 9, left + width - 2, top + depth + 17);
    glow.lineStyle(3, shade(color, 1.2), 0.14);
    glow.lineBetween(left + 8, top, left + width * 0.3, top);
  }

  private drawStatue(
    glow: Phaser.GameObjects.Graphics,
    core: Phaser.GameObjects.Graphics,
    x: number,
    y: number,
    size: number,
    color: number,
  ): void {
    const plinthW = size * 0.7;
    const plinthY = y + size * 0.34;
    core.fillStyle(FLOOR_SHADOW, 0.58);
    core.fillEllipse(x + size * 0.08, plinthY + size * 0.18, plinthW * 1.2, size * 0.18);
    core.fillStyle(STONE_DEEP, 0.98);
    core.fillRect(x - plinthW / 2, plinthY, plinthW, size * 0.16);
    core.fillStyle(STONE_TOP, 0.9);
    core.fillPoints([
      { x: x - plinthW / 2 + 7, y: plinthY - 8 },
      { x: x + plinthW / 2 - 7, y: plinthY - 8 },
      { x: x + plinthW / 2, y: plinthY },
      { x: x - plinthW / 2, y: plinthY },
    ], true);
    // Oblique hoplite statue: mantle/body, head, upraised spear and round shield.
    core.fillStyle(shade(color, 0.56), 1);
    core.fillTriangle(x - size * 0.26, plinthY, x + size * 0.24, plinthY, x + size * 0.05, y - size * 0.02);
    core.fillStyle(shade(color, 0.9), 1);
    core.fillCircle(x - size * 0.03, y - size * 0.28, size * 0.16);
    core.fillStyle(shade(color, 0.72), 0.98);
    core.fillRect(x + size * 0.12, y - size * 0.2, size * 0.25, size * 0.36);
    core.lineStyle(3, STONE_SHADOW, 0.9);
    core.lineBetween(x + size * 0.24, y - size * 0.12, x + size * 0.43, y + size * 0.12);
    core.lineStyle(2, shade(color, 1.2), 0.86);
    core.strokeCircle(x - size * 0.23, y - size * 0.03, size * 0.2);
    core.lineStyle(1.5, STONE_TOP, 0.5);
    core.lineBetween(x - size * 0.3, y - size * 0.03, x - size * 0.15, y - size * 0.03);
    glow.lineStyle(3, shade(color, 1.25), 0.14);
    glow.lineBetween(x - size * 0.22, y - size * 0.48, x - size * 0.02, y - size * 0.48);
  }

  private drawAltar(
    glow: Phaser.GameObjects.Graphics,
    core: Phaser.GameObjects.Graphics,
    x: number,
    y: number,
    size: number,
    color: number,
  ): void {
    const half = size / 2;
    const baseY = y + size * 0.2;
    core.fillStyle(FLOOR_SHADOW, 0.6);
    core.fillEllipse(x + size * 0.08, baseY + size * 0.18, size * 1.1, size * 0.2);
    // Two stepped plinths, each with a light top and a dark riser.
    for (let step = 0; step < 2; step += 1) {
      const w = size * (0.92 - step * 0.12);
      const sy = baseY - step * size * 0.15;
      core.fillStyle(STONE_DEEP, 0.98);
      core.fillRect(x - w / 2, sy, w, size * 0.14);
      core.fillStyle(shade(color, 0.96), 0.95);
      core.fillPoints([
        { x: x - w / 2 + 5, y: sy - 7 },
        { x: x + w / 2 - 5, y: sy - 7 },
        { x: x + w / 2, y: sy },
        { x: x - w / 2, y: sy },
      ], true);
    }
    const bodyW = size * 0.7;
    const bodyTop = baseY - size * 0.48;
    core.fillStyle(shade(color, 0.58), 1);
    core.fillRect(x - bodyW / 2, bodyTop, bodyW, size * 0.36);
    core.fillStyle(shade(color, 1.05), 1);
    core.fillPoints([
      { x: x - bodyW / 2 + 6, y: bodyTop - 8 },
      { x: x + bodyW / 2 - 6, y: bodyTop - 8 },
      { x: x + bodyW / 2, y: bodyTop },
      { x: x - bodyW / 2, y: bodyTop },
    ], true);
    // Bowl/rune is the only warm emissive detail in the stone set.
    core.fillStyle(0xffb020, 0.85);
    core.fillCircle(x, bodyTop - 2, size * 0.11);
    core.fillStyle(0xfff066, 0.9);
    core.fillTriangle(x - size * 0.07, bodyTop - 5, x + size * 0.07, bodyTop - 5, x, bodyTop - size * 0.27);
    core.lineStyle(1.5, STONE_SHADOW, 0.9);
    core.lineBetween(x + bodyW * 0.28, bodyTop + 5, x + bodyW * 0.21, bodyTop + size * 0.2);
    glow.lineStyle(5, 0xffb020, 0.16);
    glow.strokeCircle(x, bodyTop - 2, size * 0.2);
  }

  private drawBarricade(
    glow: Phaser.GameObjects.Graphics,
    core: Phaser.GameObjects.Graphics,
    x: number,
    y: number,
    width: number,
    height: number,
    color: number,
  ): void {
    const left = x - width / 2;
    core.fillStyle(FLOOR_SHADOW, 0.58);
    core.fillEllipse(x + width * 0.08, y + height * 0.32, width * 1.1, height * 0.28);
    // Two filled timber/bronze beams with stout feet; no floating strokes.
    core.fillStyle(shade(color, 0.48), 1);
    core.fillRect(left + width * 0.08, y - height * 0.38, width * 0.84, height * 0.17);
    core.fillStyle(shade(color, 0.78), 1);
    core.fillRect(left + width * 0.08, y + height * 0.05, width * 0.84, height * 0.17);
    core.fillStyle(shade(color, 1.08), 0.92);
    core.fillPoints([
      { x: left + width * 0.08, y: y - height * 0.38 },
      { x: left + width * 0.92, y: y - height * 0.38 },
      { x: left + width * 0.86, y: y - height * 0.26 },
      { x: left + width * 0.14, y: y - height * 0.26 },
    ], true);
    core.fillStyle(STONE_DEEP, 0.98);
    core.fillRect(left + width * 0.12, y + height * 0.15, width * 0.1, height * 0.38);
    core.fillRect(left + width * 0.78, y + height * 0.15, width * 0.1, height * 0.38);
    core.lineStyle(2, STONE_SHADOW, 0.8);
    core.lineBetween(left + width * 0.2, y + height * 0.38, left + width * 0.31, y - height * 0.45);
    core.lineBetween(left + width * 0.68, y - height * 0.45, left + width * 0.8, y + height * 0.38);
    glow.lineStyle(3, shade(color, 1.2), 0.12);
    glow.lineBetween(left + width * 0.12, y - height * 0.4, left + width * 0.4, y - height * 0.4);
  }

  // Contenedor: cuadrado lleno tenue + marco grueso + dos bandas (look de caja
  // de carga). Silueta sólida que se lee de inmediato como "objeto".
  private drawCrate(
    glow: Phaser.GameObjects.Graphics,
    core: Phaser.GameObjects.Graphics,
    x: number,
    y: number,
    s: number,
    color: number,
    rot: number,
  ): void {
    const h = s / 2;
    const pt = Props.rotor(x, y, rot);
    const a = pt(-h, -h);
    const b = pt(h, -h);
    const c = pt(h, h);
    const d = pt(-h, h);

    // Glow: marco grueso difuso.
    glow.lineStyle(6, color, 0.5);
    glow.strokePoints([a, b, c, d], true);

    // Core: relleno tenue + marco nítido + bandas de refuerzo.
    core.fillStyle(color, 0.18);
    core.fillPoints([a, b, c, d], true);
    core.lineStyle(2, color, 1);
    core.strokePoints([a, b, c, d], true);
    // Dos bandas horizontales (refuerzos del contenedor).
    const l1a = pt(-h, -h * 0.33);
    const l1b = pt(h, -h * 0.33);
    const l2a = pt(-h, h * 0.33);
    const l2b = pt(h, h * 0.33);
    core.lineStyle(1, color, 0.7);
    core.lineBetween(l1a.x, l1a.y, l1b.x, l1b.y);
    core.lineBetween(l2a.x, l2a.y, l2b.x, l2b.y);
  }

  // Cristal: rombo alargado con núcleo brillante y facetas internas.
  private drawCrystal(
    glow: Phaser.GameObjects.Graphics,
    core: Phaser.GameObjects.Graphics,
    x: number,
    y: number,
    s: number,
    color: number,
    rot: number,
  ): void {
    const h = s / 2;
    const pt = Props.rotor(x, y, rot);
    const top = pt(0, -h * 1.35);
    const right = pt(h * 0.85, 0);
    const bot = pt(0, h * 1.35);
    const left = pt(-h * 0.85, 0);

    // Glow: contorno grueso difuso.
    glow.lineStyle(6, color, 0.5);
    glow.strokePoints([top, right, bot, left], true);

    // Core: relleno + contorno nítido + facetas desde el centro.
    core.fillStyle(color, 0.28);
    core.fillPoints([top, right, bot, left], true);
    core.lineStyle(2, color, 1);
    core.strokePoints([top, right, bot, left], true);
    core.lineStyle(1, color, 0.6);
    core.lineBetween(x, y, top.x, top.y);
    core.lineBetween(x, y, right.x, right.y);
    core.lineBetween(x, y, left.x, left.y);
    // Núcleo brillante.
    core.fillStyle(0xffffff, 0.8);
    core.fillCircle(x, y, Math.max(2, s * 0.11));
  }

  // Pilar: anillo doble lleno (vista cenital de una columna luminosa) con
  // muescas radiales que dan sensación de columna estriada.
  private drawPillar(
    glow: Phaser.GameObjects.Graphics,
    core: Phaser.GameObjects.Graphics,
    x: number,
    y: number,
    s: number,
    color: number,
  ): void {
    const baseW = s * 0.84;
    const baseH = s * 0.3;
    const shaftW = s * 0.42;
    const baseY = y + s * 0.33;
    const shaftTop = y - s * 0.28;
    // Contact shadow + two stacked square plinths give the pillar a grounded
    // footprint rather than a floating ring.
    core.fillStyle(FLOOR_SHADOW, 0.62);
    core.fillEllipse(x + s * 0.08, baseY + baseH * 0.42, baseW * 1.1, baseH * 0.72);
    const baseTop = [
      { x: x - baseW / 2 + 7, y: baseY - baseH / 2 },
      { x: x + baseW / 2 - 7, y: baseY - baseH / 2 },
      { x: x + baseW / 2, y: baseY },
      { x: x - baseW / 2, y: baseY },
    ];
    core.fillStyle(shade(color, 0.96), 1);
    core.fillPoints(baseTop, true);
    core.fillStyle(shade(color, 0.55), 0.98);
    core.fillPoints([
      { x: x - baseW / 2, y: baseY },
      { x: x + baseW / 2, y: baseY },
      { x: x + baseW / 2 - 3, y: baseY + baseH * 0.42 },
      { x: x - baseW / 2 + 3, y: baseY + baseH * 0.42 },
    ], true);
    core.fillStyle(shade(color, 0.8), 1);
    core.fillRect(x - baseW * 0.42, baseY - baseH * 0.42, baseW * 0.84, baseH * 0.22);
    // Shaft: fluted body with a darker south face and light north-west edge.
    const shaftLeft = x - shaftW / 2;
    const shaftRight = x + shaftW / 2;
    core.fillStyle(shade(color, 0.62), 1);
    core.fillRect(shaftLeft, shaftTop, shaftW, baseY - shaftTop - baseH * 0.24);
    core.fillStyle(shade(color, 1.12), 0.95);
    core.fillRect(shaftLeft + 3, shaftTop + 2, shaftW * 0.2, baseY - shaftTop - baseH * 0.3);
    core.lineStyle(1.5, STONE_SHADOW, 0.72);
    for (let i = 1; i < 4; i += 1) {
      const fx = shaftLeft + (shaftW * i) / 4;
      core.lineBetween(fx, shaftTop + 5, fx, baseY - baseH * 0.34);
    }
    // Capital: abacus slab + trapezoid echinus, overhanging the shaft.
    const capW = s * 0.62;
    const capY = shaftTop - s * 0.06;
    core.fillStyle(shade(color, 1.08), 1);
    core.fillRect(x - capW / 2, capY, capW, s * 0.1);
    core.fillStyle(shade(color, 0.66), 0.98);
    core.fillTriangle(x - capW * 0.36, capY + s * 0.1, x + capW * 0.36, capY + s * 0.1, x, capY + s * 0.22);
    core.lineStyle(1.5, STONE_TOP, 0.65);
    core.lineBetween(x - capW / 2 + 5, capY + 2, x + capW / 2 - 5, capY + 2);
    glow.lineStyle(3, shade(color, 1.3), 0.14);
    glow.lineBetween(x - capW / 2, capY, x + capW * 0.1, capY);
  }

  // Rejilla: cuadrado con barras paralelas (look de tapa de ventilación / grilla
  // de piso). Trama clara que se distingue de la caja sólida.
  private drawGrate(
    glow: Phaser.GameObjects.Graphics,
    core: Phaser.GameObjects.Graphics,
    x: number,
    y: number,
    s: number,
    color: number,
    rot: number,
  ): void {
    const h = s / 2;
    const pt = Props.rotor(x, y, rot);
    const a = pt(-h, -h);
    const b = pt(h, -h);
    const c = pt(h, h);
    const d = pt(-h, h);

    // Glow: marco difuso.
    glow.lineStyle(5, color, 0.45);
    glow.strokePoints([a, b, c, d], true);

    // Core: marco nítido + 4 barras internas paralelas.
    core.lineStyle(2, color, 1);
    core.strokePoints([a, b, c, d], true);
    core.lineStyle(1, color, 0.7);
    const bars = 4;
    for (let i = 1; i < bars; i++) {
      const t = -h + (s * i) / bars;
      const p1 = pt(-h, t);
      const p2 = pt(h, t);
      core.lineBetween(p1.x, p1.y, p2.x, p2.y);
    }
  }

  // Conducto: cápsula alargada (tubo) con una banda central y juntas en los
  // extremos. Forma horizontal que rompe la monotonía de cuadrados.
  private drawConduit(
    glow: Phaser.GameObjects.Graphics,
    core: Phaser.GameObjects.Graphics,
    x: number,
    y: number,
    s: number,
    color: number,
    rot: number,
  ): void {
    const halfLen = s * 0.8;
    const halfW = s * 0.28;
    const pt = Props.rotor(x, y, rot);
    const a = pt(-halfLen, -halfW);
    const b = pt(halfLen, -halfW);
    const c = pt(halfLen, halfW);
    const d = pt(-halfLen, halfW);

    // Glow: cuerpo grueso difuso.
    glow.lineStyle(6, color, 0.5);
    glow.strokePoints([a, b, c, d], true);

    // Core: cuerpo lleno tenue + contorno + juntas (2 anillos verticales).
    core.fillStyle(color, 0.16);
    core.fillPoints([a, b, c, d], true);
    core.lineStyle(2, color, 1);
    core.strokePoints([a, b, c, d], true);
    core.lineStyle(1, color, 0.7);
    for (const jx of [-halfLen * 0.4, halfLen * 0.4]) {
      const j1 = pt(jx, -halfW);
      const j2 = pt(jx, halfW);
      core.lineBetween(j1.x, j1.y, j2.x, j2.y);
    }
  }

  // Baldosa agrietada: cuadrado tenue con grietas quebradas atravesándola.
  private drawCrackedTile(
    glow: Phaser.GameObjects.Graphics,
    core: Phaser.GameObjects.Graphics,
    x: number,
    y: number,
    s: number,
    color: number,
    rng: () => number,
  ): void {
    const h = s / 2;

    // Glow: marco difuso para que la baldosa exista de lejos.
    glow.lineStyle(4, color, 0.35);
    glow.strokeRect(x - h, y - h, s, s);

    // Core: marco nítido + 3 grietas quebradas marcadas.
    core.lineStyle(1.5, color, 0.85);
    core.strokeRect(x - h, y - h, s, s);
    core.lineStyle(1.5, color, 1);
    for (let k = 0; k < 3; k++) {
      const sx = x - h + rng() * s;
      let py = y - h;
      core.beginPath();
      core.moveTo(sx, py);
      let px = sx;
      const steps = 3;
      for (let i = 1; i <= steps; i++) {
        px += (rng() - 0.5) * s * 0.55;
        py = y - h + (s * i) / steps;
        core.lineTo(px, py);
      }
      core.strokePath();
    }
  }

  /** Libera todos los GameObjects y detiene los tweens de pulso. */
  destroy(): void {
    for (const t of this.tweens) t.stop();
    this.tweens.length = 0;
    for (const o of this.objects) o.destroy();
    this.objects.length = 0;
  }
}
