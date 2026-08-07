import Phaser from "phaser";
import type { InputMessage } from "@neon/shared";
import {
  mouseInput,
  pointInsideCanvas,
  gateWhileAimFrozen,
  screenToWorldPoint,
  type AutoFireGate,
} from "./mouseAim";

// Lee teclado + mouse (desktop). El puntero apunta de forma continua y el
// servidor/PracticeRoom decide la cadencia; no hay click de disparo.
export class Controls {
  private keys: Record<string, Phaser.Input.Keyboard.Key>;
  private pointer: Phaser.Input.Pointer;
  private readonly canvas: HTMLCanvasElement;
  private pointerInsideCanvas = false;
  private documentFocused = typeof document === "undefined" || document.hasFocus();
  private pageVisible = typeof document === "undefined" || document.visibilityState !== "hidden";
  private gameplayActive = true;
  private aimFrozen = false;
  private frozenPointerInsideCanvas = false;
  private lastWorldAim?: { x: number; y: number };

  private readonly onPointerEnter = () => {
    this.pointerInsideCanvas = true;
  };
  private readonly onPointerLeave = () => {
    this.pointerInsideCanvas = false;
  };
  private readonly onWindowBlur = () => {
    this.documentFocused = false;
  };
  private readonly onWindowFocus = () => {
    this.documentFocused = typeof document === "undefined" || document.hasFocus();
  };
  private readonly onVisibilityChange = () => {
    this.pageVisible = typeof document === "undefined" || document.visibilityState !== "hidden";
  };
  private readonly onWindowPointerMove = (event: PointerEvent) => {
    const rect = this.canvas.getBoundingClientRect();
    this.pointerInsideCanvas = pointInsideCanvas(event.clientX, event.clientY, rect);
  };

  constructor(private scene: Phaser.Scene) {
    const kb = scene.input.keyboard!;
    this.keys = {
      up: kb.addKey("W"),
      down: kb.addKey("S"),
      left: kb.addKey("A"),
      right: kb.addKey("D"),
      upArr: kb.addKey(Phaser.Input.Keyboard.KeyCodes.UP),
      downArr: kb.addKey(Phaser.Input.Keyboard.KeyCodes.DOWN),
      leftArr: kb.addKey(Phaser.Input.Keyboard.KeyCodes.LEFT),
      rightArr: kb.addKey(Phaser.Input.Keyboard.KeyCodes.RIGHT),
    };
    this.pointer = scene.input.activePointer;
    this.canvas = scene.game.canvas;
    this.canvas.addEventListener("pointerenter", this.onPointerEnter);
    this.canvas.addEventListener("pointerover", this.onPointerEnter);
    this.canvas.addEventListener("pointerleave", this.onPointerLeave);
    window.addEventListener("blur", this.onWindowBlur);
    window.addEventListener("focus", this.onWindowFocus);
    window.addEventListener("pointermove", this.onWindowPointerMove);
    document.addEventListener("visibilitychange", this.onVisibilityChange);
    this.refreshPointerInsideCanvas();
  }

  /** Disable desktop auto-fire while overlays, death or tab changes own focus. */
  setGameplayActive(active: boolean): void {
    this.gameplayActive = active;
    if (active) this.refreshPointerInsideCanvas();
  }

  /** Freeze the last valid world target while DOM upgrade controls are open. */
  setAimFrozen(frozen: boolean): void {
    if (frozen && !this.aimFrozen) this.frozenPointerInsideCanvas = this.pointerInsideCanvas;
    this.aimFrozen = frozen;
    if (!frozen) this.refreshPointerInsideCanvas();
  }

  getAutoFireGate(): AutoFireGate {
    return {
      pointerInsideCanvas: this.pointerInsideCanvas,
      documentFocused: this.documentFocused,
      pageVisible: this.pageVisible,
      gameplayActive: this.gameplayActive,
    };
  }

  // self = posición del jugador en mundo; el pointer se convierte con la
  // cámara cada frame para conservar aim preciso aunque haya zoom/resize.
  read(self: { x: number; y: number }): InputMessage {
    let moveX = 0;
    let moveY = 0;
    if (this.keys.left.isDown || this.keys.leftArr.isDown) moveX -= 1;
    if (this.keys.right.isDown || this.keys.rightArr.isDown) moveX += 1;
    if (this.keys.up.isDown || this.keys.upArr.isDown) moveY -= 1;
    if (this.keys.down.isDown || this.keys.downArr.isDown) moveY += 1;

    const camera = this.scene.cameras.main;
    const event = this.pointer.event as Partial<PointerEvent> | undefined;
    const rect = this.canvas.getBoundingClientRect();
    const candidate =
      Number((camera as unknown as { rotation?: number }).rotation ?? 0) === 0 &&
      event &&
      typeof event.clientX === "number" &&
      typeof event.clientY === "number"
        ? screenToWorldPoint(
            { x: event.clientX, y: event.clientY },
            rect,
            { width: this.scene.scale.width, height: this.scene.scale.height },
            {
              x: camera.x,
              y: camera.y,
              scrollX: camera.scrollX,
              scrollY: camera.scrollY,
              zoom: camera.zoom,
            },
          )
        : camera.getWorldPoint(this.pointer.x, this.pointer.y);
    if (!this.aimFrozen && this.pointerInsideCanvas) this.lastWorldAim = { x: candidate.x, y: candidate.y };
    const world = this.lastWorldAim ?? candidate;
    const gate = gateWhileAimFrozen(this.getAutoFireGate(), this.aimFrozen, this.frozenPointerInsideCanvas);
    return mouseInput(moveX, moveY, self, world, gate);
  }

  destroy(): void {
    this.canvas.removeEventListener("pointerenter", this.onPointerEnter);
    this.canvas.removeEventListener("pointerover", this.onPointerEnter);
    this.canvas.removeEventListener("pointerleave", this.onPointerLeave);
    window.removeEventListener("blur", this.onWindowBlur);
    window.removeEventListener("focus", this.onWindowFocus);
    window.removeEventListener("pointermove", this.onWindowPointerMove);
    document.removeEventListener("visibilitychange", this.onVisibilityChange);
  }

  private refreshPointerInsideCanvas(): void {
    const event = this.pointer.event as Partial<MouseEvent> | undefined;
    if (
      !event ||
      typeof event.clientX !== "number" ||
      typeof event.clientY !== "number" ||
      !Number.isFinite(event.clientX) ||
      !Number.isFinite(event.clientY)
    ) return;
    this.pointerInsideCanvas = pointInsideCanvas(
      event.clientX,
      event.clientY,
      this.canvas.getBoundingClientRect(),
    );
  }
}
