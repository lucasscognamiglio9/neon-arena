import Phaser from "phaser";
import { UI_COLORS, UI_FONT } from "../ui/tokens";

/** Tipo de arma soportado por la retícula. */
export type WeaponKind = "ranged" | "melee";

/**
 * Retícula de apuntado para game-feel de Neon Arena.
 * Un solo Graphics persistente (depth -50, blend ADD); nunca crea GameObjects por frame.
 */
export class AimReticle {
  private readonly scene: Phaser.Scene;
  private readonly g: Phaser.GameObjects.Graphics;
  private readonly autoLabel: Phaser.GameObjects.Text;
  private visible = true;
  private destroyed = false;

  constructor(scene: Phaser.Scene) {
    this.scene = scene;
    this.g = scene.add.graphics();
    this.g.setDepth(-50);
    this.g.setBlendMode(Phaser.BlendModes.ADD);
    this.autoLabel = scene.add
      .text(0, 0, "AUTO", {
        fontFamily: UI_FONT.mono,
        fontSize: "9px",
        fontStyle: "bold",
        color: UI_COLORS.ink,
        stroke: UI_COLORS.bg,
        strokeThickness: 2,
      })
      .setOrigin(0, 1)
      .setDepth(-49)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setVisible(false);
  }

  setVisible(visible: boolean): void {
    this.visible = visible;
    this.g.setVisible(visible);
    this.autoLabel.setVisible(visible && this.autoLabel.visible);
    if (!visible) this.g.clear();
  }

  update(
    originX: number,
    originY: number,
    aimX: number,
    aimY: number,
    range: number,
    firing: boolean,
    weaponKind: WeaponKind,
    accent: number,
  ): void {
    if (this.destroyed || !this.visible) return;

    // Color acento validado a 0..0xffffff.
    const color = Phaser.Math.Clamp(Math.floor(accent) || 0, 0, 0xffffff);

    // Alcance mínimo 20px.
    const r = Math.max(range, 20);

    // Dirección de apuntado normalizada (fallback: hacia la derecha).
    let dx = aimX - originX;
    let dy = aimY - originY;
    const len = Math.hypot(dx, dy);
    if (len > 0.0001) {
      dx /= len;
      dy /= len;
    } else {
      dx = 1;
      dy = 0;
    }
    const endX = originX + dx * r;
    const endY = originY + dy * r;
    const autoFireActive = Boolean(firing);
    this.autoLabel
      .setVisible(autoFireActive)
      .setPosition(endX + 9, endY - 8)
      .setColor(`#${color.toString(16).padStart(6, "0")}`);

    // Pulso de disparo con el reloj de la escena (sin tweens por frame).
    const pulse = firing ? 1 + 0.25 * Math.sin(this.scene.time.now * 0.03) : 1;
    const alphaBoost = firing ? 0.35 : 0;

    this.g.clear();

    // Guía tenue desde el origen hasta el extremo.
    this.g.lineStyle(1, color, 0.18 + alphaBoost * 0.5);
    this.g.beginPath();
    this.g.moveTo(originX, originY);
    this.g.lineTo(endX, endY);
    this.g.strokePath();

    if (weaponKind === "ranged") {
      this.drawRanged(endX, endY, color, pulse, alphaBoost);
    } else {
      this.drawMelee(originX, originY, endX, endY, dx, dy, r, color, pulse, alphaBoost);
    }
  }

  /** Ranged: punto central + cuatro brackets en el extremo. */
  private drawRanged(
    x: number,
    y: number,
    color: number,
    pulse: number,
    alphaBoost: number,
  ): void {
    const g = this.g;
    const a = 0.85 + alphaBoost;

    // Punto central.
    g.fillStyle(color, a);
    g.fillCircle(x, y, 1.5 * pulse);

    // Brackets: 4 esquinas en L alrededor del punto.
    const gap = 6 * pulse;
    const arm = 4 * pulse;
    g.lineStyle(1.5, color, a);
    for (const sx of [-1, 1]) {
      for (const sy of [-1, 1]) {
        const cx = x + sx * gap;
        const cy = y + sy * gap;
        g.beginPath();
        g.moveTo(cx + sx * arm, cy);
        g.lineTo(cx, cy);
        g.lineTo(cx, cy + sy * arm);
        g.strokePath();
      }
    }
  }

  /** Melee: abanico segmentado en el origen + retícula de alcance en el extremo. */
  private drawMelee(
    originX: number,
    originY: number,
    endX: number,
    endY: number,
    dx: number,
    dy: number,
    range: number,
    color: number,
    pulse: number,
    alphaBoost: number,
  ): void {
    const g = this.g;
    const baseAngle = Math.atan2(dy, dx);
    const spread = Math.PI / 3; // abanico de 60°
    const segments = 7;
    const fanRadius = range * 0.55 * pulse;

    // Arco segmentado: trazos cortos con huecos entre ellos.
    g.lineStyle(2, color, 0.5 + alphaBoost);
    for (let i = 0; i < segments; i++) {
      const t0 = baseAngle - spread / 2 + (spread * i) / segments;
      const t1 = baseAngle - spread / 2 + (spread * (i + 0.7)) / segments;
      g.beginPath();
      g.arc(originX, originY, fanRadius, t0, t1);
      g.strokePath();
    }

    // Bordes del abanico: líneas radiales tenues.
    g.lineStyle(1, color, 0.25 + alphaBoost * 0.5);
    for (const edge of [-spread / 2, spread / 2]) {
      g.beginPath();
      g.moveTo(originX, originY);
      g.lineTo(
        originX + Math.cos(baseAngle + edge) * fanRadius,
        originY + Math.sin(baseAngle + edge) * fanRadius,
      );
      g.strokePath();
    }

    // Retícula de alcance: rombo pixel en el extremo.
    const s = 4 * pulse;
    g.lineStyle(1.5, color, 0.9 + alphaBoost);
    g.beginPath();
    g.moveTo(endX, endY - s);
    g.lineTo(endX + s, endY);
    g.lineTo(endX, endY + s);
    g.lineTo(endX - s, endY);
    g.closePath();
    g.strokePath();
  }

  destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    this.autoLabel.destroy();
    this.g.destroy();
  }
}
