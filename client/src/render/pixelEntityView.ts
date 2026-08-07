import Phaser from "phaser";
import {
  PixelSpriteView,
  type PixelSpriteKind,
  type SpriteAnimation,
} from "./pixelSpriteView";

/**
 * Adaptador de escena para el renderer pixel-art de Luna.
 *
 * PixelSpriteView se concentra en la silueta y los one-shots; este wrapper
 * conserva los datos de lectura que la arena ya tenía (nombre y barra de HP)
 * sin duplicar el cuerpo ni crear objetos en el hot loop.
 */
export interface PixelEntityVisual {
  kind: PixelSpriteKind;
  color: number;
  radius: number;
  name?: string;
  weaponId?: string;
  friendly?: boolean;
}

export class PixelEntityView {
  private readonly sprite: PixelSpriteView;
  private readonly nameText?: Phaser.GameObjects.Text;
  private readonly hpBar: Phaser.GameObjects.Graphics;
  private readonly radius: number;
  private readonly friendly: boolean;
  private animation: SpriteAnimation = "idle";

  constructor(scene: Phaser.Scene, visual: PixelEntityVisual) {
    this.radius = visual.radius;
    this.friendly = Boolean(visual.friendly);
    this.sprite = new PixelSpriteView(scene, {
      kind: visual.kind,
      color: visual.color,
      radius: visual.radius,
      weaponId: visual.weaponId,
    });

    const root = this.sprite.getContainer();
    if (visual.name) {
      this.nameText = scene.add
        .text(0, -this.radius - 12, visual.name, {
          fontFamily: "monospace",
          fontSize: "11px",
          color: this.toHex(visual.color),
          fontStyle: "bold",
        })
        .setOrigin(0.5)
        .setShadow(0, 1, "#05060a", 3, false, true);
      root.add(this.nameText);
    }

    this.hpBar = scene.add.graphics();
    this.hpBar.setVisible(false);
    root.add(this.hpBar);
  }

  setPosition(x: number, y: number): void {
    this.sprite.setPosition(x, y);
  }

  setFacing(dx: number, dy: number): void {
    if (Math.hypot(dx, dy) > 0.01) this.sprite.setFacing(dx, dy);
  }

  setAim(aimX: number, aimY: number): void {
    this.sprite.setFacing(aimX, aimY);
  }

  setAnimation(animation: SpriteAnimation): void {
    if (animation === this.animation) return;
    this.animation = animation;
    this.sprite.setAnimation(animation);
  }

  /** One-shot de ataque: no cambia el loop idle/walk que retomará el sprite. */
  triggerAttack(): void {
    this.sprite.setAnimation("attack");
  }

  /** One-shot de impacto para confirmar daño autoritativo. */
  triggerHit(): void {
    this.sprite.setAnimation("hit");
  }

  setState(state: { dead?: boolean; charging?: boolean }): void {
    this.sprite.setState(state);
  }

  setHp(hp: number, maxHp: number): void {
    if (maxHp <= 0 || hp >= maxHp) {
      this.hpBar.setVisible(false);
      return;
    }
    const frac = Phaser.Math.Clamp(hp / maxHp, 0, 1);
    const w = this.radius * 2;
    const h = 4;
    const x = -this.radius;
    const y = -this.radius - 6;
    const fill = this.friendly ? 0x39ff14 : 0xff2d6b;
    this.hpBar.clear();
    this.hpBar.fillStyle(0x05060a, 0.72);
    this.hpBar.fillRect(x, y, w, h);
    this.hpBar.fillStyle(fill, 1);
    this.hpBar.fillRect(x, y, w * frac, h);
    this.hpBar.setVisible(true);
  }

  setWeapon(weaponId: string): void {
    this.sprite.setWeapon(weaponId);
  }

  setVisible(visible: boolean): void {
    this.sprite.setVisible(visible);
  }

  setAlpha(alpha: number): void {
    this.sprite.setAlpha(alpha);
  }

  destroy(): void {
    this.sprite.destroy();
  }

  private toHex(color: number): string {
    return `#${Math.max(0, color >>> 0).toString(16).padStart(6, "0").slice(-6)}`;
  }
}
