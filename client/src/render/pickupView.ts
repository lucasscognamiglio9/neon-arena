import Phaser from "phaser";
import { pickupVisualFor, type PickupVisualKind } from "./pickupVisuals";

/**
 * Procedural pickup view.  The core bitmap is persistent; only the tiny halo
 * and feedback ring are redrawn while the Atlas timeline is scrubbed.
 */
export class PickupView {
  private readonly container: Phaser.GameObjects.Container;
  private readonly haloGfx: Phaser.GameObjects.Graphics;
  private readonly coreGfx: Phaser.GameObjects.Graphics;
  private readonly feedbackGfx: Phaser.GameObjects.Graphics;
  private readonly kind: PickupVisualKind;
  private readonly accent: number;
  private readonly halo: number;
  private readonly pulseHz: number;
  private timeMs = 0;
  private userScale = 1;

  constructor(scene: Phaser.Scene, kind: string, x = 0, y = 0, color?: number) {
    const spec = pickupVisualFor(kind);
    this.kind = spec.kind;
    this.accent = color ?? spec.accent;
    this.halo = spec.halo;
    this.pulseHz = spec.pulseHz;
    // Props/map live around -300 and actors/projectiles around 0; pickups sit
    // between them so a hoplite can occlude the icon without it disappearing
    // under the marble footprint.
    this.container = scene.add.container(x, y).setDepth(-100);

    this.haloGfx = scene.add.graphics().setBlendMode(Phaser.BlendModes.ADD);
    this.coreGfx = scene.add.graphics();
    this.feedbackGfx = scene.add.graphics().setBlendMode(Phaser.BlendModes.ADD);
    this.container.add([this.haloGfx, this.coreGfx, this.feedbackGfx]);
    this.drawCore(spec.silhouette);
    this.drawHalo(0);
    this.setTime(0);
  }

  setPosition(x: number, y: number): void {
    this.container.setPosition(x, y);
  }

  setTime(timeMs: number): void {
    this.timeMs = Math.max(0, timeMs);
    const phase = this.timeMs * 0.001 * this.pulseHz * Math.PI * 2;
    const pulse = 0.5 + 0.5 * Math.sin(phase);
    this.container.setScale(this.userScale * (1 + pulse * 0.08));
    this.haloGfx.setAlpha(0.38 + pulse * 0.3);
    this.drawHalo(pulse);
    this.drawFeedback(pulse);
  }

  setScale(scale: number): void {
    this.userScale = Math.max(0.1, scale);
    this.setTime(this.timeMs);
  }

  setVisible(visible: boolean): void {
    this.container.setVisible(visible);
  }

  setAlpha(alpha: number): void {
    this.container.setAlpha(Math.max(0, Math.min(1, alpha)));
  }

  destroy(): void {
    this.container.destroy();
  }

  private drawCore(rows: readonly string[]): void {
    const cell = 4;
    const ox = -(rows[0]?.length ?? 0) * cell * 0.5;
    const oy = -rows.length * cell * 0.5;
    const outline = 0x0a0e1a;
    for (let row = 0; row < rows.length; row += 1) {
      for (let col = 0; col < rows[row].length; col += 1) {
        const glyph = rows[row][col];
        if (glyph === ".") continue;
        const color = glyph === "o" ? outline : glyph === "g" ? 0xffffff : this.accent;
        this.coreGfx.fillStyle(color, 1);
        this.coreGfx.fillRect(ox + col * cell, oy + row * cell, cell, cell);
      }
    }
  }

  private drawHalo(pulse: number): void {
    this.haloGfx.clear();
    const radius = 19 + pulse * 5;
    this.haloGfx.fillStyle(this.halo, 0.1);
    this.haloGfx.fillCircle(0, 0, radius);
    this.haloGfx.lineStyle(1.5, this.accent, 0.35 + pulse * 0.25);
    this.haloGfx.strokeCircle(0, 0, radius * 0.72);
  }

  private drawFeedback(pulse: number): void {
    this.feedbackGfx.clear();
    if (this.kind === "health") {
      // Plus-shaped particles keep health recognizable in monochrome captures.
      this.feedbackGfx.lineStyle(1.5, this.accent, 0.28 + pulse * 0.35);
      this.feedbackGfx.lineBetween(-13, -3 - pulse * 2, -13, -7 - pulse * 4);
      this.feedbackGfx.lineBetween(13, 4 + pulse * 2, 13, 8 + pulse * 4);
      this.feedbackGfx.lineBetween(-4, -13, -8 - pulse * 2, -13);
    } else {
      // Aspis feedback is a six-sided ring plus a slow sheen line.
      this.feedbackGfx.lineStyle(1.5, this.accent, 0.3 + pulse * 0.32);
      const radius = 15 + pulse * 2;
      this.feedbackGfx.beginPath();
      for (let i = 0; i < 6; i += 1) {
        const angle = -Math.PI / 2 + (i * Math.PI) / 3;
        const x = Math.cos(angle) * radius;
        const y = Math.sin(angle) * radius;
        if (i === 0) this.feedbackGfx.moveTo(x, y);
        else this.feedbackGfx.lineTo(x, y);
      }
      this.feedbackGfx.closePath();
      this.feedbackGfx.strokePath();
      this.feedbackGfx.lineStyle(1, 0xffffff, 0.35 + pulse * 0.25);
      const sheen = -10 + pulse * 20;
      this.feedbackGfx.lineBetween(sheen, -11, sheen + 5, 11);
    }
  }

}
