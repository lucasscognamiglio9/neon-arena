import Phaser from "phaser";
import { ARENA, PLAYER, getWeapon, RARITY_COLOR, getCreepType } from "@neon/shared";
import { createArena, createPracticeArena, hasConfiguredServer, joinArenaById, sendInput, type ArenaRoomLike } from "../net/room";
import { Controls } from "../input/controls";
import { isTouchDevice, TouchControls } from "../input/touch";
import { aimEndpoint } from "../input/aim";
import { Juice } from "../render/juice";
import { Hud } from "../ui/hud";
import { hideUpgrades, showUpgrades } from "../ui/upgradeOverlay";
import { showLobby } from "../ui/lobby";
import { showOnboarding } from "../ui/onboarding";
import { getDeviceId, getName, setName } from "../identity";
import { Minimap } from "../ui/minimap";
import { showEndScreen, hideEndScreen } from "../ui/endScreen";
import { showLegend } from "../ui/legend";
import { Smoother } from "../net/interp";
import { startMusic } from "../audio/music";
import { PixelEntityView } from "../render/pixelEntityView";
import { spriteKindForCreep } from "../render/spriteInventory";
import { ProjectileView } from "../render/projectileView";
import { AimReticle } from "../render/aimReticle";
import { ZoneBackground } from "../render/zones";
import { Props } from "../render/props";
import { PickupView } from "../render/pickupView";
import {
  ARENA_CENTER,
  weaponMuzzleOrigin,
  type ShotEvent,
  type FlameEvent,
  type ImpactEvent,
  type ExplosionEvent,
} from "@neon/shared";
import {
  SELF_LOOK,
  RIVAL_LOOK,
  BOT_LOOK,
  ALLY_LOOK,
  creepLook,
} from "../render/visuals";
import {
  initAudio,
  sfxShoot,
  sfxHit,
  sfxKill,
  sfxLevelUp,
  sfxDeath,
  sfxPickup,
} from "../audio/sfx";

const COLOR = {
  proj: 0xfff066,
  grid: 0x0e1630,
};

interface FeedbackState {
  level: number;
  hp: number;
  shield: number;
  alive: boolean;
}

export class ArenaScene extends Phaser.Scene {
  private room?: ArenaRoomLike;
  private controls!: Controls | TouchControls;
  private juice!: Juice;
  private hud!: Hud;
  private minimap!: Minimap;
  private aimReticle!: AimReticle;
  private smoother = new Smoother();
  private ended = false;
  // Invalidates callbacks from an upgrade dialog when the authoritative match
  // transitions to game-over or a rematch.
  private upgradeEpoch = 0;
  // DOM upgrade/end overlays sit above Phaser. Aim freezes to the last valid
  // world point while the overlay is open, but auto-fire keeps ticking.
  // entidades ricas (jugadores/creeps/allies/loot) y proyectiles pixel-art
  private views = new Map<string, PixelEntityView>();
  private projSprites = new Map<string, ProjectileView>();
  private camTarget!: Phaser.GameObjects.Rectangle; // objetivo invisible que sigue la cámara
  private selfId = "";
  private bg!: ZoneBackground; // fondo estático de zonas (gradiente + grilla + anillos)
  private props!: Props; // objetos decorativos neon estáticos (cajas/cristales/pilares)
  private zoneRing!: Phaser.GameObjects.Graphics; // anillo que se cierra (dinámico)
  private pickupViews = new Map<string, PickupView>();
  private pickupKinds = new Map<string, string>();

  private prevCreeps = new Map<
    string,
    { x: number; y: number; color: number; kind: string; hp: number }
  >();
  private prevPlayersHp = new Map<string, number>();
  private prevPlayersPos = new Map<string, { x: number; y: number }>();
  private prevAlliesPos = new Map<string, { x: number; y: number }>();
  private dyingPlayers = new Map<string, number>();
  private dyingCreeps = new Map<string, { x: number; y: number; expiresAt: number }>();
  private lastHitFeedbackAt = new Map<string, number>();
  private prevSelf: FeedbackState = { level: 1, hp: 100, shield: 0, alive: true };

  constructor() {
    super("arena");
  }

  async create() {
    this.cameras.main.setBackgroundColor("#05060a");
    this.bg = new ZoneBackground(this);
    // Props owns the single shared MAP_OBSTACLES render layer; gameplay
    // collision uses the same geometry on the server and PracticeRoom.
    this.props = new Props(this, { includeMapCover: true });
    // Anillo que se cierra: Graphics reusado, se redibuja cada frame en update().
    this.zoneRing = this.add.graphics().setDepth(-500);
    this.juice = new Juice(this);
    this.hud = new Hud(this);
    this.minimap = new Minimap(this);
    this.aimReticle = new AimReticle(this);
    this.aimReticle.setVisible(false); // se enciende recién al entrar a una sala
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.aimReticle.destroy();
    });
    this.camTarget = this.add.rectangle(0, 0, 1, 1, 0, 0);

    this.input.once("pointerdown", () => {
      initAudio();
      startMusic();
    });

    const practiceRoute = document.body.dataset.neonPractice === "true";

    // Onboarding de dos pasos: primero controles, luego el brief de la arena.
    // También corre en Practice para que el link público no entre directo a
    // jugar. Se espera antes de crear TouchControls para que los joysticks no
    // asomen debajo de la pantalla inicial en mobile.
    await showOnboarding();

    // lobby: nombre + crear/unirse por código. Identidad anónima persistente.
    const deviceId = getDeviceId();
    const cachedCollection = this.loadCachedCollection();
    const choice = practiceRoute
      ? { name: getName() ?? "Practice Pilot", mode: "practice" as const, roomCode: null }
      : await showLobby({
          initialName: getName() ?? "",
          collection: cachedCollection.map((id) => getWeapon(id).name),
          serverAvailable: hasConfiguredServer,
        });
    setName(choice.name);

    try {
      this.room = choice.mode === "practice" || !hasConfiguredServer
        ? createPracticeArena({ name: choice.name, deviceId })
        : choice.mode === "create"
          ? await createArena({ name: choice.name, deviceId })
          : await joinArenaById(choice.roomCode!, { name: choice.name, deviceId });
    } catch (e) {
      this.add
        .text(20, 20, "No se pudo conectar/unir :(\n" + e, { color: "#ff2d6b" })
        .setScrollFactor(0);
      return;
    }
    const room = this.room;
    if (!room) return;
    this.selfId = room.sessionId;
    this.controls = isTouchDevice() ? new TouchControls() : new Controls(this);
    this.setInputGameplayActive(true);
    this.aimReticle.setVisible(true);
    this.cameras.main.setBounds(0, 0, ARENA.width, ARENA.height);
    this.cameras.main.startFollow(this.camTarget, true, 0.12, 0.12);
    // Perspectiva: zoom-out para "ver más lejos". Responsivo — en pantallas
    // angostas (mobile vertical) alejamos más para no jugar en un pozo.
    this.applyZoom();
    this.scale.on(Phaser.Scale.Events.RESIZE, this.applyZoom, this);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.scale.off(Phaser.Scale.Events.RESIZE, this.applyZoom, this);
      void this.room?.leave?.();
      this.upgradeEpoch += 1;
      hideUpgrades();
      this.controls?.setAimFrozen(false);
      this.setInputGameplayActive(false);
      this.controls?.destroy();
    });
    this.showRoomCode(room.roomId, room.roomId === "PRACTICE");
    showLegend();

    room.onMessage("profile", (m: { collection: string[] }) => {
      this.saveCachedCollection(m.collection);
    });
    room.onMessage("shot", (m: ShotEvent) => this.handleShot(m));
    room.onMessage("flame", (m: FlameEvent) => this.handleFlame(m));
    room.onMessage("impact", (m: ImpactEvent) => this.handleImpact(m));
    room.onMessage("explosion", (m: ExplosionEvent) => this.handleExplosion(m));
    room.onMessage("melee", (m: any) => this.drawMeleeArc(m));
    room.onMessage("levelup", (m: { choices: string[] }) => {
      const epoch = ++this.upgradeEpoch;
      this.controls.setAimFrozen(true);
      showUpgrades(m.choices, (id) => {
        if (epoch !== this.upgradeEpoch || this.room?.state.phase !== "playing") return;
        room.send("upgrade", id);
        // The callback runs immediately before the overlay removes itself.
        this.controls.setAimFrozen(false);
      });
    });
    room.onMessage(
      "pickup",
      (m: { weaponId?: string; kind?: "health" | "shield"; value?: number; x: number; y: number; isNew?: boolean }) => {
        if (m.kind) {
          const color = m.kind === "health" ? 0x39ff14 : 0x18e0ff;
          this.juice.explosion(m.x, m.y, color);
          this.floatText(m.x, m.y, m.kind === "health" ? `+${m.value ?? 0} HP` : `+${m.value ?? 0} SHIELD`, color);
          this.juice.shake(0.005);
          sfxPickup();
          return;
        }
        if (!m.weaponId) return;
        const w = getWeapon(m.weaponId);
        const color = RARITY_COLOR[w.rarity];
        this.juice.explosion(m.x, m.y, color);
        const label = m.isNew ? `¡NUEVA! ${w.name}` : w.name;
        this.floatText(m.x, m.y, label, color);
        this.juice.shake(m.isNew ? 0.012 : 0.005);
        sfxPickup();
      }
    );
  }

  private collectionKey = "neon.collection";

  private loadCachedCollection(): string[] {
    try {
      const raw = localStorage.getItem(this.collectionKey);
      return raw ? (JSON.parse(raw) as string[]) : [];
    } catch {
      return [];
    }
  }

  private saveCachedCollection(c: string[]) {
    try {
      localStorage.setItem(this.collectionKey, JSON.stringify(c));
    } catch {
      /* sin localStorage: no pasa nada */
    }
  }

  private showRoomCode(code: string, practice = false) {
    const el = document.createElement("div");
    el.id = "neon-arena-room-code";
    el.textContent = practice ? "PRACTICE · LOCAL · SIN SERVIDOR" : `SALA: ${code}`;
    el.style.cssText = `
      position:fixed; top:10px; left:12px; z-index:40;
      font-family:ui-monospace,SFMono-Regular,Menlo,monospace; font-weight:800;
      letter-spacing:.12em; text-transform:uppercase; color:#18e0ff;
      text-shadow:0 0 8px #18e0ff; font-size:12px;
      background:linear-gradient(135deg,rgba(16,26,45,.86),rgba(5,6,10,.68));
      padding:8px 11px; clip-path:polygon(0 6px,6px 0,100% 0,100% calc(100% - 6px),calc(100% - 6px) 100%,0 100%);
      border:1px solid #18e0ff88; cursor:pointer; backdrop-filter:blur(12px);
      box-shadow:0 0 0 1px #39ff1422 inset,0 0 18px #18e0ff24;`;
    el.title = practice ? "Simulación local en este navegador" : "Click para copiar";
    if (!practice) el.onclick = () => navigator.clipboard?.writeText(code).catch(() => {});
    document.body.appendChild(el);
  }

  private floatText(x: number, y: number, str: string, color: number, size = 20) {
    const t = this.add
      .text(x, y, str, {
        fontFamily: "system-ui, sans-serif",
        fontSize: `${size}px`,
        color: "#" + color.toString(16).padStart(6, "0"),
        fontStyle: "bold",
      })
      .setOrigin(0.5);
    t.setBlendMode(Phaser.BlendModes.ADD);
    this.tweens.add({
      targets: t,
      y: y - 50,
      alpha: 0,
      duration: 900,
      onComplete: () => t.destroy(),
    });
  }

  private drawMeleeArc(m: {
    x: number;
    y: number;
    aimX: number;
    aimY: number;
    range: number;
    arcDeg: number;
    weapon: string;
  }) {
    const color = RARITY_COLOR[getWeapon(m.weapon).rarity];
    const g = this.add.graphics({ x: m.x, y: m.y });
    g.setBlendMode(Phaser.BlendModes.ADD);
    const aim = Math.atan2(m.aimY, m.aimX);
    const half = (m.arcDeg * Math.PI) / 180 / 2;
    g.fillStyle(color, 0.35);
    g.slice(0, 0, m.range, aim - half, aim + half, false);
    g.fillPath();
    this.tweens.add({
      targets: g,
      alpha: 0,
      scale: 1.15,
      duration: 180,
      onComplete: () => g.destroy(),
    });
  }

  /** Authoritative fire event: muzzle flash and weapon attack clip. */
  private handleShot(m: ShotEvent): void {
    const aimX = Number(m.aimX ?? 1);
    const aimY = Number(m.aimY ?? 0);
    const weaponId = String(m.weapon ?? "pistol");
    const fallback = weaponMuzzleOrigin(Number(m.x), Number(m.y), aimX, aimY, weaponId, PLAYER.radius);
    const originX = Number.isFinite(m.originX) ? m.originX : fallback.x;
    const originY = Number.isFinite(m.originY) ? m.originY : fallback.y;
    this.juice.muzzle(originX, originY, aimX, aimY);
    const view = this.views.get(m.id);
    if (view) {
      view.setAim(aimX, aimY);
      view.triggerAttack();
    }
  }

  /** A flamethrower is a sustained stream: each authoritative tick owns one
   * short-lived plume so a stopped stream naturally fades without client state.
   */
  private handleFlame(m: FlameEvent): void {
    const aimX = Number(m.aimX ?? 1);
    const aimY = Number(m.aimY ?? 0);
    const weaponId = String(m.weapon ?? "flamethrower");
    const fallback = weaponMuzzleOrigin(Number(m.x), Number(m.y), aimX, aimY, weaponId, PLAYER.radius);
    const originX = Number.isFinite(m.originX) ? m.originX : fallback.x;
    const originY = Number.isFinite(m.originY) ? m.originY : fallback.y;
    this.juice.muzzle(originX, originY, aimX, aimY);
    const view = this.views.get(m.id);
    if (view) {
      view.setAim(aimX, aimY);
      view.triggerAttack();
    }

    const color = RARITY_COLOR[getWeapon(weaponId).rarity];
    const angle = Math.atan2(aimY, aimX);
    const half = (Number(m.coneDeg ?? 42) * Math.PI) / 360;
    const range = Math.max(1, Number(m.range ?? 250));
    const plume = this.add.graphics({ x: originX, y: originY });
    plume.setBlendMode(Phaser.BlendModes.ADD);
    plume.fillStyle(color, 0.16);
    plume.slice(0, 0, range, angle - half, angle + half, false);
    plume.fillPath();
    plume.lineStyle(2, 0xffd60a, 0.52);
    plume.arc(0, 0, range, angle - half, angle + half, false);
    const duration = Math.max(80, Number(m.duration ?? 0.12) * 1000 * 1.25);
    this.tweens.add({
      targets: plume,
      alpha: 0,
      duration,
      ease: "Quad.easeOut",
      onComplete: () => plume.destroy(),
    });
  }

  /** Non-splash removals still need a visible impact at their final point. */
  private handleImpact(m: ImpactEvent): void {
    if (Number(m.splashRadius ?? 0) > 0) return;
    const color = RARITY_COLOR[getWeapon(String(m.weapon ?? "pistol")).rarity];
    this.juice.explosion(Number(m.x), Number(m.y), color);
  }

  /** Rocket impact is deliberately multi-stage: particles/fireball plus the
   * floor-break shockwave, debris and scorch ring already owned by Juice. */
  private handleExplosion(m: ExplosionEvent): void {
    const weaponId = String(m.weapon ?? "rocket");
    const color = RARITY_COLOR[getWeapon(weaponId).rarity];
    this.juice.explosion(Number(m.x), Number(m.y), color);
    if (weaponId === "rocket") {
      this.juice.floorBreak(Number(m.x), Number(m.y), color);
      this.juice.shake(0.012);
    }
  }

  private drawGrid() {
    const g = this.add.graphics();
    g.lineStyle(1, COLOR.grid, 1);
    for (let x = 0; x <= ARENA.width; x += 120) {
      g.lineBetween(x, 0, x, ARENA.height);
    }
    for (let y = 0; y <= ARENA.height; y += 120) {
      g.lineBetween(0, y, ARENA.width, y);
    }
  }

  // Dibuja el anillo que se cierra: borde neón pulsante + tinte rojo de peligro
  // apenas por fuera. Reusa el mismo Graphics (.clear() cada frame). Si el radio
  // es <= 0 no dibuja nada.
  private drawZoneRing(radius: number) {
    const g = this.zoneRing;
    g.clear();
    if (!radius || radius <= 0) return;

    const { x, y } = ARENA_CENTER;
    // Pulso suave (~1.4 Hz) para el brillo del borde.
    const pulse = 0.6 + 0.4 * Math.sin(this.time.now / 220);

    // Banda de peligro: un trazo ancho rojo translúcido por fuera del anillo.
    g.lineStyle(60, 0xff2d6b, 0.06 + 0.03 * pulse);
    g.strokeCircle(x, y, radius + 30);

    // Halo neón ancho y tenue.
    g.lineStyle(10, 0x18e0ff, 0.12 * pulse);
    g.strokeCircle(x, y, radius);
    // Borde brillante fino.
    g.lineStyle(2.5, 0x9bf3ff, 0.5 + 0.4 * pulse);
    g.strokeCircle(x, y, radius);
  }

  // Zoom de cámara según el viewport: alejamos para ver más arena. En pantallas
  // angostas (mobile vertical) usamos un zoom menor (ves más) y en monitores
  // anchos uno más cercano. El HUD/minimapa/joysticks van con scrollFactor(0),
  // así que no los afecta: solo cambia cuánto mundo entra en pantalla.
  private applyZoom() {
    const w = this.scale.width;
    // ~0.6 en teléfonos angostos → ~0.85 en pantallas anchas.
    const zoom = Phaser.Math.Clamp(0.6 + (w - 360) / 1500, 0.66, 0.88);
    this.cameras.main.setZoom(zoom);
  }

  private setInputGameplayActive(active: boolean): void {
    this.controls?.setGameplayActive(active);
  }

  /** Keep the follow target finite and inside the playable player envelope. */
  private cameraFollowPoint(x: number, y: number): { x: number; y: number } {
    return {
      x: Phaser.Math.Clamp(Number.isFinite(x) ? x : ARENA.width / 2, PLAYER.radius, ARENA.width - PLAYER.radius),
      y: Phaser.Math.Clamp(Number.isFinite(y) ? y : ARENA.height / 2, PLAYER.radius, ARENA.height - PLAYER.radius),
    };
  }

  private blob(color: number, radius: number): Phaser.GameObjects.Arc {
    const a = this.add.circle(0, 0, radius, color, 1);
    a.setStrokeStyle(2, 0xffffff, 0.25);
    a.setBlendMode(Phaser.BlendModes.ADD);
    return a;
  }

  update() {
    if (!this.room) return;
    const state: any = this.room.state;
    const liveIds = new Set<string>();

    // --- jugadores (vos / rivales / bots) ---
    state.players.forEach((p: any, id: string) => {
      liveIds.add(id);
      const isSelf = id === this.selfId;
      let v = this.views.get(id);
      if (!v) {
        const look = isSelf ? SELF_LOOK : p.isBot ? BOT_LOOK : RIVAL_LOOK;
        v = new PixelEntityView(this, {
          kind: "player",
          color: look.color,
          radius: 18,
          name: isSelf ? "TÚ" : p.name,
          weaponId: p.weaponId,
          friendly: isSelf,
        });
        this.views.set(id, v);
      }
      this.smoother.track(id, p.x, p.y);
      const sp = this.smoother.value(id, 0.25);
      v.setPosition(sp.x, sp.y);
      // Keep the sprite visible long enough for PixelSpriteView's death one-shot
      // to read. Dead players are hidden after the 900ms puff, not before it.
      if (p.alive) {
        this.dyingPlayers.delete(id);
        v.setVisible(true);
      } else {
        const expiresAt = this.dyingPlayers.get(id) ?? this.time.now + 900;
        this.dyingPlayers.set(id, expiresAt);
        v.setVisible(this.time.now < expiresAt);
      }
      v.setHp(p.hp, p.maxHp);
      v.setWeapon(p.weaponId);
      v.setAim(p.aimX, p.aimY);
      v.setState({ dead: !p.alive });

      const previousPosition = this.prevPlayersPos.get(id);
      const moving = Boolean(
        previousPosition &&
          Math.hypot(sp.x - previousPosition.x, sp.y - previousPosition.y) > 0.2,
      );
      if (!isSelf) v.setAnimation(moving ? "walk" : "idle");
      this.prevPlayersPos.set(id, { x: sp.x, y: sp.y });

      const hp = Number(p.hp ?? 0);
      const previousHp = this.prevPlayersHp.get(id);
      const hitKey = `player:${id}`;
      if (
        previousHp !== undefined &&
        hp < previousHp &&
        this.canShowHit(hitKey)
      ) {
        const damage = previousHp - hp;
        v.triggerHit();
        this.juice.damageNumber(sp.x, sp.y - 22, damage, isSelf ? 0xff2d6b : 0xfff066);
        sfxHit();
      }
      this.prevPlayersHp.set(id, hp);

      if (isSelf) {
        const follow = this.cameraFollowPoint(sp.x, sp.y);
        this.camTarget.setPosition(follow.x, follow.y);
        const stateAllowsInput = state.phase === "playing" && Boolean(p.alive);
        this.setInputGameplayActive(stateAllowsInput);
        const input = this.controls.read({ x: p.x, y: p.y });
        sendInput(this.room!, input);
        v.setAnimation(Math.hypot(input.moveX, input.moveY) > 0.08 ? "walk" : "idle");
        v.setState({ charging: Boolean(input.firing) });
        this.aimReticle.setVisible(stateAllowsInput);
        const weapon = getWeapon(String(p.weaponId ?? "pistol"));
        const aimRange = Math.max(40, weapon.range);
        const aimTip = aimEndpoint(
          { x: sp.x, y: sp.y },
          { x: input.aimX, y: input.aimY },
          aimRange
        );
        this.aimReticle.update(
          sp.x,
          sp.y,
          aimTip.x,
          aimTip.y,
          aimRange,
          input.firing,
          weapon.kind,
          RARITY_COLOR[weapon.rarity]
        );
        this.detectSelfFeedback(p);
      }
    });

    // --- creeps (horda mala) ---
    const creepNow = new Map<
      string,
      { x: number; y: number; color: number; kind: string; hp: number }
    >();
    state.creeps.forEach((c: any, id: string) => {
      liveIds.add(id);
      this.dyingCreeps.delete(id);
      const type = getCreepType(c.kind);
      const look = creepLook(c.kind);
      const hp = Number(c.hp ?? 0);
      const previous = this.prevCreeps.get(id);
      const tookHit = Boolean(previous && hp < previous.hp && this.canShowHit(`creep:${id}`));
      if (tookHit) {
        const damage = (previous?.hp ?? hp) - hp;
        this.juice.damageNumber(c.x, c.y - type.radius - 8, damage, look.color);
        sfxHit();
      }
      creepNow.set(id, { x: c.x, y: c.y, color: look.color, kind: c.kind, hp });
      let v = this.views.get(id);
      if (!v) {
        v = new PixelEntityView(this, {
          kind: spriteKindForCreep(String(c.kind)),
          color: look.color,
          radius: type.radius,
        });
        this.views.set(id, v);
      }
      if (tookHit) v.triggerHit();
      this.smoother.track(id, c.x, c.y);
      const sp = this.smoother.value(id, 0.25);
      v.setPosition(sp.x, sp.y);
      v.setHp(c.hp, type.hp);
      if (previous) v.setFacing(c.x - previous.x, c.y - previous.y);
      v.setAnimation(previous && Math.hypot(c.x - previous.x, c.y - previous.y) > 0.2 ? "walk" : "idle");
    });
    for (const [id, prev] of this.prevCreeps) {
      if (!creepNow.has(id)) {
        this.lastHitFeedbackAt.delete(`creep:${id}`);
        const dyingView = this.views.get(id);
        if (dyingView) {
          dyingView.setVisible(true);
          dyingView.setPosition(prev.x, prev.y);
          dyingView.setState({ dead: true });
          dyingView.setAnimation("death");
          this.dyingCreeps.set(id, { x: prev.x, y: prev.y, expiresAt: this.time.now + 900 });
        }
        this.juice.explosion(prev.x, prev.y, prev.color);
        sfxKill();
        // TEMPORAL: hasta que exista la bomba server-autoritativa, mostramos la
        // animación de romper-el-suelo al morir un creep ELITE.
        if (prev.kind === "elite") this.juice.floorBreak(prev.x, prev.y);
        // +XP flotante para los creeps que más valen (rusher/tank/elite)
        const xp = getCreepType(prev.kind).xp;
        if (xp >= 6) this.floatText(prev.x, prev.y - 12, `+${xp}`, 0xfff066, 16);
      }
    }
    this.prevCreeps = creepNow;

    // Keep removed creeps in the scene for the procedural death one-shot.
    // Their state is still authoritative (they are gone from `state.creeps`),
    // but the client owns this short-lived visual grace period.
    for (const [id, dying] of this.dyingCreeps) {
      const v = this.views.get(id);
      if (!v || this.time.now >= dying.expiresAt) {
        v?.destroy();
        this.views.delete(id);
        this.dyingCreeps.delete(id);
        this.smoother.drop(id);
        continue;
      }
      v.setPosition(dying.x, dying.y);
    }

    // --- allies (bots buenos) ---
    state.allies.forEach((a: any, id: string) => {
      liveIds.add(id);
      let v = this.views.get(id);
      if (!v) {
        v = new PixelEntityView(this, {
          kind: "ally",
          color: ALLY_LOOK.color,
          radius: 13,
          friendly: true,
        });
        this.views.set(id, v);
      }
      this.smoother.track(id, a.x, a.y);
      const sp = this.smoother.value(id, 0.25);
      v.setPosition(sp.x, sp.y);
      v.setHp(a.hp, a.maxHp);
      const previousPosition = this.prevAlliesPos.get(id);
      const moving = Boolean(
        previousPosition &&
          Math.hypot(sp.x - previousPosition.x, sp.y - previousPosition.y) > 0.2,
      );
      if (moving && previousPosition) v.setFacing(sp.x - previousPosition.x, sp.y - previousPosition.y);
      v.setAnimation(moving ? "walk" : "idle");
      this.prevAlliesPos.set(id, { x: sp.x, y: sp.y });
    });

    // --- loot de armas (cristal pixel + anillo por rareza) ---
    state.loot.forEach((l: any, id: string) => {
      liveIds.add(id);
      let v = this.views.get(id);
      if (!v) {
        const w = getWeapon(l.weaponId);
        v = new PixelEntityView(this, {
          kind: "loot",
          color: RARITY_COLOR[w.rarity],
          radius: 13,
          name: w.name,
          weaponId: l.weaponId,
        });
        this.views.set(id, v);
      }
      v.setPosition(l.x, l.y);
      v.setAnimation("idle");
    });

    // --- pickups de supervivencia (salud/escudo) ---
    const pickupIds = new Set<string>();
    state.pickups?.forEach((pickup: any, id: string) => {
      pickupIds.add(id);
      let view = this.pickupViews.get(id);
      if (!view || this.pickupKinds.get(id) !== String(pickup.kind)) {
        view?.destroy();
        view = new PickupView(this, String(pickup.kind), Number(pickup.x), Number(pickup.y));
        this.pickupViews.set(id, view);
        this.pickupKinds.set(id, String(pickup.kind));
      }
      view.setPosition(Number(pickup.x), Number(pickup.y));
      view.setTime(this.time.now);
    });
    for (const [id, view] of this.pickupViews) {
      if (pickupIds.has(id)) continue;
      view.destroy();
      this.pickupViews.delete(id);
      this.pickupKinds.delete(id);
    }

    // limpiar entidades que ya no están
    for (const [id, v] of this.views) {
      if (!liveIds.has(id)) {
        const dying = this.dyingCreeps.get(id);
        if (dying && this.time.now < dying.expiresAt) continue;
        v.destroy();
        this.views.delete(id);
        this.smoother.drop(id);
      }
    }
    for (const id of this.prevPlayersHp.keys()) {
      if (!state.players?.has?.(id)) {
        this.prevPlayersHp.delete(id);
        this.lastHitFeedbackAt.delete(`player:${id}`);
      }
    }
    for (const id of this.prevPlayersPos.keys()) {
      if (!state.players?.has?.(id)) {
        this.prevPlayersPos.delete(id);
        this.dyingPlayers.delete(id);
      }
    }
    for (const id of this.prevAlliesPos.keys()) {
      if (!state.allies?.has?.(id)) this.prevAlliesPos.delete(id);
    }

    // --- proyectiles (núcleo pixel-art + punta + estela) ---
    const projIds = new Set<string>();
    state.projectiles.forEach((pr: any, id: string) => {
      projIds.add(id);
      let s = this.projSprites.get(id);
      const color = RARITY_COLOR[getWeapon(pr.kind).rarity];
      if (!s) {
        s = new ProjectileView(
          this,
          projectileVisualKind(String(pr.kind)),
          color,
          Number(pr.pierce ?? 0)
        );
        this.projSprites.set(id, s);
        sfxShoot();
      }
      s.setVelocity(Number(pr.vx ?? 0), Number(pr.vy ?? 0));
      s.setPosition(Number(pr.x ?? 0), Number(pr.y ?? 0));
    });
    for (const [id, s] of this.projSprites) {
      if (!projIds.has(id)) {
        s.destroy();
        this.projSprites.delete(id);
      }
    }

    // --- anillo que se cierra (battle-royale) ---
    this.drawZoneRing(state.zoneRadius);
    this.bg.setHazard(Number(state.zoneRadius ?? 0), this.time.now);

    // --- HUD + minimapa ---
    this.hud.update(state, this.selfId);
    this.minimap.update(state, this.selfId);

    // --- fin / reinicio de partida ---
    if (state.phase === "ended" && !this.ended) {
      this.ended = true;
      this.upgradeEpoch += 1;
      hideUpgrades();
      this.controls.setAimFrozen(false);
      this.setInputGameplayActive(false);
      const winner = state.players.get(state.winnerId);
      const me = state.players.get(this.selfId);
      showEndScreen({
        winnerName: winner?.name ?? "Nadie",
        isWinner: state.winnerId === this.selfId,
        kills: me?.kills ?? 0,
        onRematch: () => location.reload(),
      });
    } else if (state.phase === "playing" && this.ended) {
      // el server reinició la sala automáticamente: volvemos a jugar
      this.ended = false;
      this.upgradeEpoch += 1;
      hideUpgrades();
      this.controls.setAimFrozen(false);
      hideEndScreen();
    }
  }

  /** Evita que el contacto continuo convierta cada tick de red en spam visual. */
  private canShowHit(key: string): boolean {
    const now = this.time.now;
    const last = this.lastHitFeedbackAt.get(key) ?? -Infinity;
    if (now - last < 90) return false;
    this.lastHitFeedbackAt.set(key, now);
    return true;
  }

  // Feedback del jugador local: level-up, daño, muerte.
  private detectSelfFeedback(p: any) {
    if (p.level > this.prevSelf.level) {
      sfxLevelUp();
      this.floatText(p.x, p.y - 36, `LEVEL ${p.level}`, SELF_LOOK.color, 18);
    }
    if (p.hp < this.prevSelf.hp || Number(p.shield ?? 0) < this.prevSelf.shield) {
      this.cameras.main.flash(70, 60, 0, 12); // destello rojo sutil
      this.juice.shake();
    }
    if (!p.alive && this.prevSelf.alive) {
      this.juice.explosion(p.x, p.y, SELF_LOOK.color);
      this.juice.shake(0.02);
      sfxDeath();
    }
    this.prevSelf = { level: p.level, hp: p.hp, shield: Number(p.shield ?? 0), alive: p.alive };
  }
}

/**
 * Traduce el id de arma autoritativo a una silueta pixel-art de proyectil.
 * La forma comunica el perfil exacto del arsenal: rifle es lanza, escopeta
 * abanico, lanzallamas llama y cohete tubo con estela.
 */
function projectileVisualKind(weaponId: string): "pistol" | "pellet" | "beam" | "smg" | "flame" | "rocket" {
  switch (weaponId) {
    case "shotgun": return "pellet";
    case "rifle": return "beam";
    case "smg": return "smg";
    case "flamethrower": return "flame";
    case "rocket": return "rocket";
    case "pistol":
    default: return "pistol";
  }
}
