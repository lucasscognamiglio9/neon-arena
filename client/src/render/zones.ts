import Phaser from "phaser";
import { ARENA, ARENA_CENTER, ARENA_MAXR, ZONES } from "@neon/shared";
import { HAZARD_COLORS, hazardVisualState } from "./hazardVisuals";

// Fondo estático de zonas: anillos concéntricos pintados como un gradiente
// radial suave (sin costuras duras), más una grilla tenue y anillos de glow
// en cada transición. Todo se dibuja UNA sola vez al crear; cero costo por frame.
//
// El "anillo que se cierra" (battle-royale) NO vive acá: lo dibuja ArenaScene
// en update() leyendo state.zoneRadius, porque es dinámico.

const TEXTURE_KEY = "zones-bg";

// Convierte 0xRRGGBB a "#rrggbb" para el contexto 2D del canvas.
function hex(color: number): string {
  return "#" + color.toString(16).padStart(6, "0");
}

export class ZoneBackground {
  private readonly objects: Phaser.GameObjects.GameObject[] = [];
  private readonly textureKey: string;
  private readonly hazardGfx: Phaser.GameObjects.Graphics;
  private hazardRadius = ARENA_MAXR;
  private hazardTime = 0;

  constructor(private readonly scene: Phaser.Scene) {
    // Clave única por instancia para no chocar si la escena se recrea.
    this.textureKey = `${TEXTURE_KEY}-${Math.random().toString(36).slice(2)}`;

    const img = this.buildGradientImage();
    if (img) this.objects.push(img);
    this.objects.push(this.buildFloor());
    this.objects.push(this.buildGrid());
    this.objects.push(this.buildRings());
    this.hazardGfx = this.scene.add
      .graphics()
      .setDepth(-990)
      .setBlendMode(Phaser.BlendModes.NORMAL);
    this.objects.push(this.hazardGfx);
    this.objects.push(...this.buildLabels());
    this.drawHazard();
  }

  /**
   * Low-contrast stone slabs and a connected plaza/path network keep the
   * cover from reading as isolated floating cards. It is intentionally below
   * the danger tint and every prop/entity layer.
   */
  private buildFloor(): Phaser.GameObjects.Graphics {
    const g = this.scene.add.graphics();
    g.setDepth(-999.5);
    const tile = 120;
    for (let row = 0; row < Math.ceil(ARENA.height / tile); row += 1) {
      for (let col = 0; col < Math.ceil(ARENA.width / tile); col += 1) {
        const x = col * tile;
        const y = row * tile;
        const variation = ((row * 13 + col * 7) % 5) * 0.012;
        g.fillStyle(0x111d31, 0.1 + variation);
        g.fillRect(x + 3, y + 3, tile - 6, tile - 6);
        g.lineStyle(1, 0x33445a, 0.12);
        g.lineBetween(x + 3, y + 3, x + tile - 3, y + 3);
        g.lineBetween(x + 3, y + 3, x + 3, y + tile - 3);
      }
    }
    const cx = ARENA_CENTER.x;
    const cy = ARENA_CENTER.y;
    // A broad cross-plaza and four diagonal approaches join all major cover.
    g.lineStyle(190, 0x25364c, 0.15);
    g.lineBetween(0, cy, ARENA.width, cy);
    g.lineBetween(cx, 0, cx, ARENA.height);
    g.lineStyle(116, 0x2e4055, 0.13);
    g.lineBetween(0, 0, cx, cy);
    g.lineBetween(ARENA.width, 0, cx, cy);
    g.lineBetween(0, ARENA.height, cx, cy);
    g.lineBetween(ARENA.width, ARENA.height, cx, cy);
    g.fillStyle(0x293b50, 0.16);
    g.fillCircle(cx, cy, 280);
    g.lineStyle(2, 0x2bd49a, 0.12);
    g.strokeCircle(cx, cy, 260);
    g.lineStyle(1, 0x8d98a8, 0.15);
    for (let i = -2; i <= 2; i += 1) {
      g.lineBetween(cx - 220, cy + i * 38, cx + 220, cy + i * 38);
      g.lineBetween(cx + i * 38, cy - 220, cx + i * 38, cy + 220);
    }
    return g;
  }

  /**
   * Paint the live danger border without owning gameplay state.  The arena can
   * call this with its authoritative `zoneRadius`; Atlas drives it from its
   * scrub clock.  Exterior sectors use a dark tint plus diagonal chevrons, so
   * the warning remains obvious in grayscale or for color-blind players.
   */
  setHazard(radius: number, timeMs = 0): void {
    // Lobby/ended snapshots use zero to mean “no active ring”; keep the
    // warning layer hidden until the authoritative shrink has a radius.
    const next = radius <= 0 ? ARENA_MAXR : Math.min(ARENA_MAXR, radius);
    if (Math.abs(next - this.hazardRadius) < 0.5 && Math.abs(timeMs - this.hazardTime) < 32) return;
    this.hazardRadius = next;
    this.hazardTime = Math.max(0, timeMs);
    this.drawHazard();
  }

  // (1) Gradiente radial pintado a una textura canvas → Image bien atrás.
  private buildGradientImage(): Phaser.GameObjects.Image | undefined {
    const w = ARENA.width;
    const h = ARENA.height;
    const tex = this.scene.textures.createCanvas(this.textureKey, w, h);
    if (!tex) return undefined;
    const ctx = tex.getContext();

    // Base oscura de la arena por si el gradiente no cubre alguna esquina.
    ctx.fillStyle = hex(ZONES[ZONES.length - 1].color);
    ctx.fillRect(0, 0, w, h);

    // Gradiente desde el centro de la arena hasta la esquina más lejana.
    const grad = ctx.createRadialGradient(
      ARENA_CENTER.x,
      ARENA_CENTER.y,
      0,
      ARENA_CENTER.x,
      ARENA_CENTER.y,
      ARENA_MAXR,
    );
    // Color stop al inicio de cada anillo y al final de cada outerR para que
    // el color de la zona domine en su franja y se funda en la siguiente.
    grad.addColorStop(0, hex(ZONES[0].color));
    let prevStop = 0;
    for (const z of ZONES) {
      const stop = Math.min(1, z.outerR / ARENA_MAXR);
      // El color de la zona se mantiene hasta ~80% de su franja y luego mezcla.
      const mid = prevStop + (stop - prevStop) * 0.6;
      grad.addColorStop(Math.min(1, mid), hex(z.color));
      grad.addColorStop(stop, hex(z.color));
      prevStop = stop;
    }
    grad.addColorStop(1, hex(ZONES[ZONES.length - 1].color));

    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);
    tex.refresh();

    const img = this.scene.add
      .image(0, 0, this.textureKey)
      .setOrigin(0, 0)
      .setDepth(-1000); // bien al fondo, detrás de todo
    return img;
  }

  // (2) Grilla tenue (~120px) sobre el gradiente, sutil para no competir.
  private buildGrid(): Phaser.GameObjects.Graphics {
    const g = this.scene.add.graphics();
    g.setDepth(-999);
    g.lineStyle(1, 0x0e1630, 0.5);
    for (let x = 0; x <= ARENA.width; x += 120) {
      g.lineBetween(x, 0, x, ARENA.height);
    }
    for (let y = 0; y <= ARENA.height; y += 120) {
      g.lineBetween(0, y, ARENA.width, y);
    }
    return g;
  }

  // (3) Anillos de glow sutiles en cada outerR para marcar las transiciones.
  private buildRings(): Phaser.GameObjects.Graphics {
    const g = this.scene.add.graphics();
    g.setDepth(-998);
    g.setBlendMode(Phaser.BlendModes.ADD);
    for (const z of ZONES) {
      const r = z.outerR;
      if (r > ARENA_MAXR) continue; // no dibujamos el borde virtual fuera de la arena
      // Doble trazo: uno ancho muy tenue (halo) y uno fino más marcado.
      g.lineStyle(8, z.gridColor, 0.04);
      g.strokeCircle(ARENA_CENTER.x, ARENA_CENTER.y, r);
      g.lineStyle(1.5, z.gridColor, 0.18);
      g.strokeCircle(ARENA_CENTER.x, ARENA_CENTER.y, r);
    }
    return g;
  }

  // Etiqueta sutil del nombre de cada zona, ubicada hacia arriba dentro de su anillo.
  private buildLabels(): Phaser.GameObjects.Text[] {
    const labels: Phaser.GameObjects.Text[] = [];
    let innerR = 0;
    for (const z of ZONES) {
      const outerR = Math.min(z.outerR, ARENA_MAXR);
      // Punto medio del anillo, arriba del centro.
      const midR = (innerR + outerR) / 2;
      const y = ARENA_CENTER.y - midR;
      const t = this.scene.add
        .text(ARENA_CENTER.x, y, z.name.toUpperCase(), {
          fontFamily: "system-ui, sans-serif",
          fontSize: "22px",
          color: hex(z.gridColor),
          fontStyle: "bold",
        })
        .setOrigin(0.5)
        .setAlpha(0.12)
        .setDepth(-997);
      labels.push(t);
      innerR = outerR;
    }
    return labels;
  }

  private drawHazard(): void {
    const g = this.hazardGfx;
    g.clear();
    const state = hazardVisualState(this.hazardRadius, ARENA_MAXR, this.hazardTime);
    if (state.radius >= ARENA_MAXR - 1) return;

    const outer = ARENA_MAXR + 260;
    const sectors = 32;
    const pulse = state.pulse;
    const outsideAlpha = 0.18 + state.severity * 0.14 + pulse * 0.04;
    // Approximate a ring-with-hole using small annular sectors. This leaves
    // the playable interior untouched while tinting every corner outside the
    // circle, including the rectangular arena edges.
    for (let i = 0; i < sectors; i += 1) {
      const a0 = (i / sectors) * Math.PI * 2;
      const a1 = ((i + 1) / sectors) * Math.PI * 2;
      const am = (a0 + a1) * 0.5;
      const points = [
        { x: ARENA_CENTER.x + Math.cos(a0) * state.radius, y: ARENA_CENTER.y + Math.sin(a0) * state.radius },
        { x: ARENA_CENTER.x + Math.cos(a0) * outer, y: ARENA_CENTER.y + Math.sin(a0) * outer },
        { x: ARENA_CENTER.x + Math.cos(am) * outer, y: ARENA_CENTER.y + Math.sin(am) * outer },
        { x: ARENA_CENTER.x + Math.cos(a1) * outer, y: ARENA_CENTER.y + Math.sin(a1) * outer },
        { x: ARENA_CENTER.x + Math.cos(a1) * state.radius, y: ARENA_CENTER.y + Math.sin(a1) * state.radius },
      ];
      g.fillStyle(HAZARD_COLORS.exterior, outsideAlpha);
      g.beginPath();
      g.moveTo(points[0].x, points[0].y);
      for (let p = 1; p < points.length; p += 1) g.lineTo(points[p].x, points[p].y);
      g.closePath();
      g.fillPath();
    }

    const borderAlpha = 0.52 + state.severity * 0.28 + pulse * 0.16;
    g.lineStyle(10 + state.severity * 5, HAZARD_COLORS.border, 0.11 + pulse * 0.06);
    g.strokeCircle(ARENA_CENTER.x, ARENA_CENTER.y, state.radius);
    g.lineStyle(2.5 + state.severity * 1.5, HAZARD_COLORS.warning, borderAlpha);
    g.strokeCircle(ARENA_CENTER.x, ARENA_CENTER.y, state.radius);

    // Repeating chevron teeth animate around the edge and make a static
    // screenshot communicate which side of the ring is dangerous.
    g.lineStyle(2, HAZARD_COLORS.chevron, 0.6 + pulse * 0.25);
    for (let i = 0; i < sectors; i += 1) {
      const angle = ((i + (this.hazardTime / 1400) % 1) / sectors) * Math.PI * 2;
      const radial = { x: Math.cos(angle), y: Math.sin(angle) };
      const tangent = { x: -radial.y, y: radial.x };
      const center = {
        x: ARENA_CENTER.x + radial.x * (state.radius + 4),
        y: ARENA_CENTER.y + radial.y * (state.radius + 4),
      };
      const tip = { x: center.x + radial.x * 7, y: center.y + radial.y * 7 };
      const left = { x: center.x - radial.x * 3 + tangent.x * 5, y: center.y - radial.y * 3 + tangent.y * 5 };
      const right = { x: center.x - radial.x * 3 - tangent.x * 5, y: center.y - radial.y * 3 - tangent.y * 5 };
      g.beginPath();
      g.moveTo(left.x, left.y);
      g.lineTo(tip.x, tip.y);
      g.lineTo(right.x, right.y);
      g.strokePath();
    }
  }

  destroy(): void {
    for (const o of this.objects) o.destroy();
    this.objects.length = 0;
    if (this.scene.textures.exists(this.textureKey)) {
      this.scene.textures.remove(this.textureKey);
    }
  }
}
