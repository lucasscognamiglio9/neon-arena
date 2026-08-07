import {
  ALLY,
  ARENA,
  ARENA_MAXR,
  ArenaState,
  CREEP_TYPES,
  Creep,
  EPIC_LOOT,
  getCreepType,
  getWeapon,
  InputMessage,
  Loot,
  Pickup,
  PLAYER,
  Player,
  Projectile,
  UPGRADES,
  Ally,
  distToCenter,
  MAP_OBSTACLES,
  moveClampedWithObstacles,
  pointInObstacle,
  randomMapPoint,
  segmentHitsObstacle,
  weaponMuzzleOrigin,
  type FlameEvent,
  type ImpactEvent,
  type ExplosionEvent,
  type ShotEvent,
  type Upgrade,
} from "@neon/shared";
import {
  assistedAim,
  botDecision,
  coneHits,
  computeShots,
  gainXp,
  matchEndCheck,
  meleeArcHits,
  nearestTarget,
  normalize,
  segCircleHit,
  shrinkRadius,
} from "@neon/shared";
import type { ArenaRoomLike } from "../net/room";

const TICK_SECONDS = 1 / 20;
const MATCH_DURATION = 180;
const BOT_COUNT = 3;
const MAX_CREEPS = 36;
const MAX_PROJECTILES = 72;
const LOOT_LIMIT = 3;
const PICKUP_LIMIT = 5;
const PICKUP_TTL = 35;
const LOCAL_ID = "practice-player";
const PLAYER_SPAWN_MARGIN = 180;

type PracticeHandler = (message: any) => void;

interface BotControl {
  input: InputMessage;
  fireTimer: number;
  strafeSign: number;
}

export interface PracticeRoomOptions {
  name?: string;
  deviceId?: string;
  autostart?: boolean;
  rng?: () => number;
}

/**
 * A Room-shaped local transport backed by the same shared schema and
 * deterministic simulation primitives as the Colyseus room. It intentionally
 * exposes no multiplayer promises: there is one local human and three bots.
 */
export class PracticeRoom implements ArenaRoomLike {
  readonly sessionId = LOCAL_ID;
  readonly roomId = "PRACTICE";
  readonly state: ArenaState;

  private readonly random: () => number;
  private readonly handlers = new Map<string, Set<PracticeHandler>>();
  private readonly botControls = new Map<string, BotControl>();
  private readonly previousProjectileHits = new Map<string, Set<string>>();
  // Rendered projectiles start at the barrel endpoint; sweep the first tick
  // from the actor center so point-blank targets cannot be skipped.
  private readonly projectileOrigins = new Map<string, { x: number; y: number }>();
  private readonly lootTtl = new Map<string, number>();
  private readonly pickupTtl = new Map<string, number>();
  private readonly offeredUpgrades = new Map<string, string[]>();
  private timer?: ReturnType<typeof setInterval>;
  private nextId = 0;
  private spawnTimer = 0.8;
  private lootTimer = 7;
  private pickupTimer = 4;
  private pickupSequence = 0;
  private simTime = 0;
  private localFireTimer = 0;
  private eventSequence = 0;
  private input: InputMessage = { moveX: 0, moveY: 0, aimX: 1, aimY: 0, firing: false };

  constructor(options: PracticeRoomOptions = {}) {
    this.random = options.rng ?? Math.random;
    this.state = new ArenaState();
    this.state.phase = "playing";
    this.state.timeLeft = MATCH_DURATION;
    this.state.zoneRadius = ARENA_MAXR;
    this.seedWorld(options.name?.trim() || "Anon");
    if (options.autostart !== false) this.start();
  }

  send(type: string, message?: unknown): void {
    if (type === "input" && message && typeof message === "object") {
      const next = message as Partial<InputMessage>;
      this.input = {
        moveX: Number(next.moveX ?? 0),
        moveY: Number(next.moveY ?? 0),
        aimX: Number(next.aimX ?? 1),
        aimY: Number(next.aimY ?? 0),
        firing: Boolean(next.firing),
      };
      return;
    }
    if (type === "upgrade" && typeof message === "string") this.chooseUpgrade(message);
  }

  onMessage<T = any>(type: string, callback: (message: T) => void): void {
    const listeners = this.handlers.get(type) ?? new Set<PracticeHandler>();
    listeners.add(callback as PracticeHandler);
    this.handlers.set(type, listeners);
    // Match the profile message the server sends after joining. Practice has
    // no persistent collection yet, but the callback contract stays honest.
    if (type === "profile") queueMicrotask(() => callback({ collection: [] } as T));
  }

  start(): this {
    if (this.timer) return this;
    this.timer = setInterval(() => this.step(TICK_SECONDS), TICK_SECONDS * 1000);
    return this;
  }

  stop(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = undefined;
  }

  leave(): void {
    this.stop();
  }

  /** Advance one authoritative tick; exposed for deterministic tests. */
  step(dt = TICK_SECONDS): void {
    if (this.state.phase !== "playing") return;
    const delta = Math.max(0, Math.min(0.1, dt));
    this.simTime += delta;
    this.state.timeLeft = Math.max(0, this.state.timeLeft - delta);
    this.state.zoneRadius = shrinkRadius(this.state.timeLeft / MATCH_DURATION, ARENA_MAXR);
    this.applyZoneDamage(delta);
    this.driveBots(delta);
    this.movePlayers(delta);
    this.spawnCreeps(delta);
    this.moveCreeps(delta);
    this.ensureAllies();
    this.moveAllies(delta);
    this.fireWeapons(delta);
    this.moveProjectiles(delta);
    this.spawnLoot(delta);
    this.spawnPickups(delta);
    this.checkPickups();
    this.checkEnd();
  }

  private seedWorld(name: string): void {
    const local = this.makePlayer(LOCAL_ID, name, false, 0x39ff14, "pistol");
    const localSpawn = randomMapPoint(this.random, PLAYER_SPAWN_MARGIN, MAP_OBSTACLES);
    local.x = localSpawn.x;
    local.y = localSpawn.y;
    this.state.players.set(local.id, local);
    const botWeapons = ["pistol", "shotgun", "smg", "rifle", "flamethrower", "rocket"];
    for (let index = 0; index < BOT_COUNT; index += 1) {
      const id = this.id("bot");
      const bot = this.makePlayer(id, `Bot-${index + 1}`, true, [0xb066ff, 0x18e0ff, 0xffb020][index], botWeapons[index]);
      const angle = (index / BOT_COUNT) * Math.PI * 2;
      const botSpawn = this.safeSpawnPoint(PLAYER_SPAWN_MARGIN, 180);
      bot.x = botSpawn.x;
      bot.y = botSpawn.y;
      this.state.players.set(id, bot);
      this.botControls.set(id, {
        input: { moveX: 0, moveY: 0, aimX: -Math.cos(angle), aimY: -Math.sin(angle), firing: false },
        fireTimer: index * 0.2,
        strafeSign: index % 2 === 0 ? 1 : -1,
      });
    }
    for (let index = 0; index < 3; index += 1) this.spawnAlly(index);
    for (let index = 0; index < 8; index += 1) this.spawnCreep(index % 2 === 0 ? "grunt" : "rusher");
  }

  private makePlayer(id: string, name: string, isBot: boolean, _color: number, weaponId: string): Player {
    const player = new Player();
    player.id = id;
    player.name = name;
    player.isBot = isBot;
    player.hp = PLAYER.baseHp;
    player.maxHp = PLAYER.baseHp;
    player.shield = 0;
    player.maxShield = 60;
    player.weaponId = getWeapon(weaponId).id;
    return player;
  }

  private spawnAlly(index: number): void {
    const ally = new Ally();
    ally.id = this.id("ally");
    const spawn = this.safeSpawnPoint(ALLY.radius, 180);
    ally.x = spawn.x;
    ally.y = spawn.y;
    ally.hp = ALLY.hp;
    ally.maxHp = ALLY.hp;
    this.state.allies.set(ally.id, ally);
  }

  private spawnCreep(kind = this.rollCreepKind()): void {
    const creep = new Creep();
    creep.id = this.id("creep");
    creep.kind = CREEP_TYPES[kind] ? kind : "grunt";
    creep.hp = getCreepType(creep.kind).hp;
    const spawn = this.safeSpawnPoint(getCreepType(creep.kind).radius, 240);
    creep.x = spawn.x;
    creep.y = spawn.y;
    this.state.creeps.set(creep.id, creep);
  }

  private safeSpawnPoint(radius: number, avoidPlayerDistance = 0): { x: number; y: number } {
    const players = [...this.state.players.values()];
    for (let attempt = 0; attempt < 24; attempt += 1) {
      const candidate = randomMapPoint(this.random, radius, MAP_OBSTACLES);
      if (avoidPlayerDistance <= 0 || players.every((player) => {
        const dx = candidate.x - player.x;
        const dy = candidate.y - player.y;
        return dx * dx + dy * dy >= avoidPlayerDistance * avoidPlayerDistance;
      })) return candidate;
      // A constant test RNG (and a temporarily unlucky production RNG) should
      // still produce a spread-out horde instead of stacking at the player.
      const angle = (this.nextId + attempt + 1) * 2.399963229728653;
      const distance = 420 + ((attempt * 73) % 260);
      const x = Math.min(ARENA.width - radius, Math.max(radius, ARENA.width / 2 + Math.cos(angle) * distance));
      const y = Math.min(ARENA.height - radius, Math.max(radius, ARENA.height / 2 + Math.sin(angle) * distance));
      if (pointInObstacle(x, y, radius, MAP_OBSTACLES)) continue;
      if (players.every((player) => (x - player.x) ** 2 + (y - player.y) ** 2 >= avoidPlayerDistance * avoidPlayerDistance)) {
        return { x, y };
      }
    }
    return randomMapPoint(this.random, radius, MAP_OBSTACLES);
  }

  private rollCreepKind(): string {
    const roll = this.random();
    if (roll < 0.08) return "elite";
    if (roll < 0.24) return "tank";
    if (roll < 0.48) return "rusher";
    return "grunt";
  }

  private driveBots(dt: number): void {
    for (const [id, control] of this.botControls) {
      const player = this.state.players.get(id);
      if (!player || !player.alive) continue;
      const creepId = nearestTarget(player, this.state.creeps.values(), 900);
      const creep = creepId ? this.state.creeps.get(creepId) : undefined;
      const target = creep ?? [...this.state.players.values()].find((other) => other.id !== id && other.alive);
      if (!target) {
        control.input = { ...control.input, moveX: 0, moveY: 0, firing: false };
        continue;
      }
      const weapon = getWeapon(player.weaponId);
      const action = botDecision(
        {
          x: player.x,
          y: player.y,
          weaponKind: weapon.kind,
          preferredRange: weapon.kind === "ranged" ? 340 : 0,
          target,
        },
        control.strafeSign,
      );
      control.input = { ...action, firing: action.fire };
      player.aimX = action.aimX;
      player.aimY = action.aimY;
    }
  }

  private applyZoneDamage(dt: number): void {
    for (const player of this.state.players.values()) {
      if (player.alive && distToCenter(player.x, player.y) > this.state.zoneRadius) this.damagePlayer(player, 12 * dt, "");
    }
  }

  private movePlayers(dt: number): void {
    for (const player of this.state.players.values()) {
      if (!player.alive) continue;
      const input = player.id === LOCAL_ID ? this.input : this.botControls.get(player.id)?.input;
      if (!input) continue;
      const direction = normalize(input.moveX, input.moveY);
      const next = moveClampedWithObstacles(
        player,
        direction,
        PLAYER.baseSpeed * player.moveMult,
        dt,
        ARENA,
        PLAYER.radius,
        MAP_OBSTACLES,
      );
      if (input.moveX !== 0 || input.moveY !== 0) {
        player.x = next.x;
        player.y = next.y;
      }
      player.aimX = normalize(input.aimX, input.aimY).x;
      player.aimY = normalize(input.aimX, input.aimY).y;
    }
  }

  private spawnCreeps(dt: number): void {
    this.spawnTimer -= dt;
    if (this.spawnTimer > 0 || this.state.creeps.size >= MAX_CREEPS) return;
    this.spawnTimer = Math.max(0.7, 1.6 - this.state.wave * 0.01);
    this.state.wave += 1;
    const count = Math.min(3, 1 + Math.floor(this.state.wave / 6));
    for (let index = 0; index < count; index += 1) this.spawnCreep();
  }

  private moveCreeps(dt: number): void {
    const targets: Array<{ x: number; y: number; isAlly: boolean; ref: Player | Ally }> = [];
    for (const player of this.state.players.values()) if (player.alive) targets.push({ x: player.x, y: player.y, isAlly: false, ref: player });
    for (const ally of this.state.allies.values()) targets.push({ x: ally.x, y: ally.y, isAlly: true, ref: ally });
    for (const creep of this.state.creeps.values()) {
      const type = getCreepType(creep.kind);
      let target = targets[0];
      let bestDistance = Number.POSITIVE_INFINITY;
      for (const candidate of targets) {
        const distance = (candidate.x - creep.x) ** 2 + (candidate.y - creep.y) ** 2;
        if (distance < bestDistance) {
          bestDistance = distance;
          target = candidate;
        }
      }
      if (!target) continue;
      const direction = normalize(target.x - creep.x, target.y - creep.y);
      const next = moveClampedWithObstacles(creep, direction, type.speed, dt, ARENA, type.radius, MAP_OBSTACLES);
      creep.x = next.x;
      creep.y = next.y;
      const reach = target.isAlly ? ALLY.radius : PLAYER.radius;
      if (bestDistance < (reach + type.radius) ** 2) {
        target.ref.hp -= type.damage * dt;
        if (target.ref.hp <= 0 && target.isAlly) this.state.allies.delete(target.ref.id);
        if (target.ref.hp <= 0 && !target.isAlly) this.killPlayer(target.ref as Player);
      }
    }
  }

  private ensureAllies(): void {
    while (this.state.allies.size < ALLY.count) this.spawnAlly(this.state.allies.size);
  }

  private moveAllies(dt: number): void {
    for (const ally of this.state.allies.values()) {
      const creepId = nearestTarget(ally, this.state.creeps.values(), 99999);
      const creep = creepId ? this.state.creeps.get(creepId) : undefined;
      if (!creep) continue;
      const direction = normalize(creep.x - ally.x, creep.y - ally.y);
      const next = moveClampedWithObstacles(ally, direction, ALLY.speed, dt, ARENA, ALLY.radius, MAP_OBSTACLES);
      ally.x = next.x;
      ally.y = next.y;
      const type = getCreepType(creep.kind);
      if ((creep.x - ally.x) ** 2 + (creep.y - ally.y) ** 2 < (ALLY.radius + type.radius) ** 2) {
        creep.hp -= ALLY.damage * dt;
        if (creep.hp <= 0) this.state.creeps.delete(creep.id);
      }
    }
  }

  private fireWeapons(dt: number): void {
    const creeps = [...this.state.creeps.values()];
    for (const player of this.state.players.values()) {
      if (!player.alive) continue;
      const control = player.id === LOCAL_ID ? undefined : this.botControls.get(player.id);
      const input = player.id === LOCAL_ID ? this.input : control?.input;
      if (!input) continue;
      if (control) control.fireTimer -= dt;
      else this.localFireTimer -= dt;
      const weapon = getWeapon(player.weaponId);
      const targetId = nearestTarget(player, creeps, weapon.range);
      const target = targetId ? this.state.creeps.get(targetId) : undefined;
      const aim = assistedAim({ x: player.aimX, y: player.aimY }, target ? normalize(target.x - player.x, target.y - player.y) : null, 0.35);
      player.aimX = aim.x;
      player.aimY = aim.y;
      if (!input.firing || (control ? control.fireTimer > 0 : this.localFireTimer > 0)) continue;
      const cooldown = weapon.cooldown / player.rateMult;
      if (control) control.fireTimer = cooldown;
      else this.localFireTimer = cooldown;
      if (weapon.attack === "flame") {
        this.fireFlame(player, weapon, aim.x, aim.y);
        continue;
      }
      if (this.state.projectiles.size >= MAX_PROJECTILES) continue;
      const computedShots = computeShots(weapon, aim.x, aim.y, {
        damageMult: player.dmgMult,
        projectileBonus: player.projBonus,
        pierceBonus: player.pierceBonus,
        speedMult: player.projSpeedMult,
      }, this.simTime + player.x * 0.001);
      const origin = weaponMuzzleOrigin(player.x, player.y, aim.x, aim.y, weapon.id, PLAYER.radius);
      const projectileEvents: ShotEvent["projectiles"] = [];
      const shotId = this.id("shot");
      for (const shot of computedShots) {
        const projectile = new Projectile();
        projectile.id = this.id("projectile");
        projectile.ownerId = player.id;
        projectile.x = origin.x;
        projectile.y = origin.y;
        this.projectileOrigins.set(projectile.id, { x: player.x, y: player.y });
        projectile.vx = shot.vx;
        projectile.vy = shot.vy;
        projectile.dmg = shot.dmg;
        projectile.pierce = shot.pierce;
        projectile.radius = shot.radius;
        projectile.splashRadius = shot.splashRadius;
        projectile.splashDamage = shot.splashDamage;
        projectile.kind = weapon.id;
        this.state.projectiles.set(projectile.id, projectile);
        projectileEvents.push({
          id: projectile.id,
          kind: weapon.id as ShotEvent["weapon"],
          vx: projectile.vx,
          vy: projectile.vy,
          radius: projectile.radius,
          splashRadius: projectile.splashRadius,
        });
      }
      this.emit("shot", {
        id: player.id,
        shotId,
        x: player.x,
        y: player.y,
        originX: origin.x,
        originY: origin.y,
        aimX: aim.x,
        aimY: aim.y,
        weapon: weapon.id as ShotEvent["weapon"],
        projectiles: projectileEvents,
      } satisfies ShotEvent);
    }
  }

  private fireFlame(player: Player, weapon: ReturnType<typeof getWeapon>, aimX: number, aimY: number): void {
    const damage = weapon.damage * player.dmgMult;
    for (const id of coneHits(player, aimX, aimY, weapon.range, weapon.coneDeg ?? 40, this.state.creeps.values())) {
      const creep = this.state.creeps.get(id);
      if (!creep || segmentHitsObstacle(player.x, player.y, creep.x, creep.y, 0, MAP_OBSTACLES)) continue;
      creep.hp -= damage;
      if (creep.hp <= 0) {
        this.state.creeps.delete(creep.id);
        this.awardKill(player.id, getCreepType(creep.kind).xp);
      }
    }
    for (const id of coneHits(
      player,
      aimX,
      aimY,
      weapon.range,
      weapon.coneDeg ?? 40,
      [...this.state.players.values()].filter((other) => other.id !== player.id && other.alive),
    )) {
      const enemy = this.state.players.get(id);
      if (enemy && !segmentHitsObstacle(player.x, player.y, enemy.x, enemy.y, PLAYER.radius, MAP_OBSTACLES)) {
        this.damagePlayer(enemy, damage, player.id);
      }
    }
    const origin = weaponMuzzleOrigin(player.x, player.y, aimX, aimY, weapon.id, PLAYER.radius);
    this.emit("flame", {
      id: player.id,
      tick: ++this.eventSequence,
      x: player.x,
      y: player.y,
      originX: origin.x,
      originY: origin.y,
      aimX,
      aimY,
      range: weapon.range,
      coneDeg: weapon.coneDeg ?? 40,
      duration: weapon.cooldown,
      weapon: "flamethrower",
    } satisfies FlameEvent);
  }

  private swingMelee(player: Player, weapon: ReturnType<typeof getWeapon>, aimX: number, aimY: number): void {
    for (const id of meleeArcHits(player, aimX, aimY, weapon, this.state.creeps.values())) {
      const creep = this.state.creeps.get(id);
      if (!creep) continue;
      creep.hp -= weapon.damage * player.dmgMult;
      if (creep.hp <= 0) {
        this.state.creeps.delete(id);
        this.awardKill(player.id, getCreepType(creep.kind).xp);
      }
    }
    this.emit("melee", { x: player.x, y: player.y, aimX, aimY, range: weapon.range ?? 70, arcDeg: weapon.arcDeg ?? 90, weapon: weapon.id });
  }

  private moveProjectiles(dt: number): void {
    for (const projectile of this.state.projectiles.values()) {
      const spawnOrigin = this.projectileOrigins.get(projectile.id);
      const previousX = spawnOrigin?.x ?? projectile.x;
      const previousY = spawnOrigin?.y ?? projectile.y;
      this.projectileOrigins.delete(projectile.id);
      projectile.x += projectile.vx * dt;
      projectile.y += projectile.vy * dt;
      if (projectile.x < 0 || projectile.y < 0 || projectile.x > ARENA.width || projectile.y > ARENA.height) {
        this.emitImpact(projectile, "edge");
        this.removeProjectile(projectile.id);
        continue;
      }
      if (segmentHitsObstacle(previousX, previousY, projectile.x, projectile.y, projectile.radius, MAP_OBSTACLES)) {
        this.explodeProjectile(projectile, "", "obstacle");
        this.removeProjectile(projectile.id);
        continue;
      }
      const hitSet = this.previousProjectileHits.get(projectile.id) ?? new Set<string>();
      let consumed = false;
      for (const creep of this.state.creeps.values()) {
        if (
          hitSet.has(creep.id) ||
          !segCircleHit(
            previousX,
            previousY,
            projectile.x,
            projectile.y,
            creep.x,
            creep.y,
            getCreepType(creep.kind).radius + projectile.radius,
          )
        ) continue;
        hitSet.add(creep.id);
        creep.hp -= projectile.dmg;
        if (creep.hp <= 0) {
          this.state.creeps.delete(creep.id);
          this.awardKill(projectile.ownerId, getCreepType(creep.kind).xp);
        }
        if (projectile.splashRadius > 0) {
          this.explodeProjectile(projectile, creep.id);
          consumed = true;
          break;
        }
        if (projectile.pierce <= 0) {
          this.emitImpact(projectile, "entity", creep.id);
          consumed = true;
          break;
        }
        projectile.pierce -= 1;
      }
      if (!consumed) {
        for (const player of this.state.players.values()) {
          if (player.id === projectile.ownerId || !player.alive || hitSet.has(player.id)) continue;
          if (!segCircleHit(previousX, previousY, projectile.x, projectile.y, player.x, player.y, PLAYER.radius + projectile.radius)) continue;
          hitSet.add(player.id);
          this.damagePlayer(player, projectile.dmg, projectile.ownerId);
          if (projectile.splashRadius > 0) {
            this.explodeProjectile(projectile, player.id);
            consumed = true;
            break;
          }
          if (projectile.pierce <= 0) {
            this.emitImpact(projectile, "entity", player.id);
            consumed = true;
            break;
          }
          projectile.pierce -= 1;
        }
      }
      if (consumed) this.removeProjectile(projectile.id);
      else this.previousProjectileHits.set(projectile.id, hitSet);
    }
  }

  private explodeProjectile(projectile: Projectile, directHitId = "", reason: ImpactEvent["reason"] = "entity"): void {
    const impact = this.emitImpact(projectile, reason, directHitId);
    if (projectile.splashRadius <= 0 || projectile.splashDamage <= 0) return;
    const radius2 = projectile.splashRadius * projectile.splashRadius;
    const damage = projectile.dmg * projectile.splashDamage;
    for (const creep of this.state.creeps.values()) {
      if (creep.id === directHitId) continue;
      const dx = creep.x - projectile.x;
      const dy = creep.y - projectile.y;
      if (dx * dx + dy * dy > radius2) continue;
      if (segmentHitsObstacle(projectile.x, projectile.y, creep.x, creep.y, 0, MAP_OBSTACLES)) continue;
      creep.hp -= damage;
      if (creep.hp <= 0) {
        this.state.creeps.delete(creep.id);
        this.awardKill(projectile.ownerId, getCreepType(creep.kind).xp);
      }
    }
    for (const player of this.state.players.values()) {
      if (!player.alive || player.id === projectile.ownerId || player.id === directHitId) continue;
      const dx = player.x - projectile.x;
      const dy = player.y - projectile.y;
      if (dx * dx + dy * dy <= radius2 && !segmentHitsObstacle(projectile.x, projectile.y, player.x, player.y, 0, MAP_OBSTACLES)) {
        this.damagePlayer(player, damage, projectile.ownerId);
      }
    }
    this.emit("explosion", {
      ...impact,
      radius: projectile.splashRadius,
    } satisfies ExplosionEvent);
  }

  private spawnLoot(dt: number): void {
    for (const [id, ttl] of this.lootTtl) {
      if (ttl - dt <= 0) {
        this.lootTtl.delete(id);
        this.state.loot.delete(id);
      } else this.lootTtl.set(id, ttl - dt);
    }
    this.lootTimer -= dt;
    if (this.lootTimer > 0 || this.state.loot.size >= LOOT_LIMIT) return;
    this.lootTimer = 10;
    const loot = new Loot();
    loot.id = this.id("loot");
    loot.weaponId = EPIC_LOOT[Math.floor(this.random() * EPIC_LOOT.length)] ?? "shotgun";
    const spawn = randomMapPoint(this.random, 16, MAP_OBSTACLES);
    loot.x = spawn.x;
    loot.y = spawn.y;
    this.state.loot.set(loot.id, loot);
    this.lootTtl.set(loot.id, 30);
  }

  private spawnPickups(dt: number): void {
    for (const [id, ttl] of this.pickupTtl) {
      if (ttl - dt <= 0) {
        this.pickupTtl.delete(id);
        this.state.pickups.delete(id);
      } else this.pickupTtl.set(id, ttl - dt);
    }
    this.pickupTimer -= dt;
    if (this.pickupTimer > 0 || this.state.pickups.size >= PICKUP_LIMIT) return;
    this.pickupTimer = 8;
    const pickup = new Pickup();
    pickup.id = this.id("pickup");
    pickup.kind = this.pickupSequence % 2 === 0 ? "health" : "shield";
    this.pickupSequence += 1;
    pickup.value = pickup.kind === "health" ? 30 : 35;
    const spawn = randomMapPoint(this.random, 16, MAP_OBSTACLES);
    pickup.x = spawn.x;
    pickup.y = spawn.y;
    this.state.pickups.set(pickup.id, pickup);
    this.pickupTtl.set(pickup.id, PICKUP_TTL);
  }

  private checkPickups(): void {
    const player = this.state.players.get(LOCAL_ID);
    if (!player?.alive) return;
    for (const loot of this.state.loot.values()) {
      if ((player.x - loot.x) ** 2 + (player.y - loot.y) ** 2 > (PLAYER.radius + 16) ** 2) continue;
      player.weaponId = loot.weaponId;
      this.state.loot.delete(loot.id);
      this.lootTtl.delete(loot.id);
      this.emit("pickup", { weaponId: loot.weaponId, x: loot.x, y: loot.y, isNew: true });
      break;
    }
    for (const pickup of this.state.pickups.values()) {
      const distance = (player.x - pickup.x) ** 2 + (player.y - pickup.y) ** 2;
      if (distance > (PLAYER.radius + 16) ** 2) continue;
      if (pickup.kind === "health") {
        if (player.hp >= player.maxHp) continue;
        player.hp = Math.min(player.maxHp, player.hp + pickup.value);
      } else {
        if (player.shield >= player.maxShield) continue;
        player.shield = Math.min(player.maxShield, player.shield + pickup.value);
      }
      this.state.pickups.delete(pickup.id);
      this.pickupTtl.delete(pickup.id);
      this.emit("pickup", { kind: pickup.kind, value: pickup.value, x: pickup.x, y: pickup.y });
      break;
    }
  }

  private awardKill(ownerId: string, xp: number): void {
    const player = this.state.players.get(ownerId);
    if (!player) return;
    player.kills += 1;
    const previousLevel = player.level;
    const result = gainXp(player.level, player.xp, xp);
    player.level = result.level;
    player.xp = result.xp;
    if (result.leveledUp) {
      for (let index = previousLevel; index < result.level; index += 1) this.levelUp(player);
    }
  }

  private levelUp(player: Player): void {
    const choices = this.pickUpgradeChoices();
    if (player.isBot) {
      this.applyUpgrade(player, choices[0]);
      return;
    }
    player.pendingUpgrades += 1;
    this.offeredUpgrades.set(player.id, choices);
    this.emit("levelup", { level: player.level, choices });
  }

  private pickUpgradeChoices(): string[] {
    const pool = UPGRADES.map((upgrade) => upgrade.id);
    const choices: string[] = [];
    while (choices.length < 3 && pool.length > 0) {
      const index = Math.floor(this.random() * pool.length);
      choices.push(pool.splice(index, 1)[0]);
    }
    return choices;
  }

  private chooseUpgrade(id: string): void {
    const player = this.state.players.get(LOCAL_ID);
    const offered = this.offeredUpgrades.get(LOCAL_ID) ?? [];
    if (!player || player.pendingUpgrades <= 0 || !offered.includes(id)) return;
    this.applyUpgrade(player, id);
    player.pendingUpgrades -= 1;
    this.offeredUpgrades.delete(LOCAL_ID);
  }

  private applyUpgrade(player: Player, id?: string): void {
    const upgrade: Upgrade | undefined = UPGRADES.find((candidate) => candidate.id === id);
    if (!upgrade) return;
    const stats = {
      dmgMult: player.dmgMult,
      rateMult: player.rateMult,
      projBonus: player.projBonus,
      pierceBonus: player.pierceBonus,
      projSpeedMult: player.projSpeedMult,
      moveMult: player.moveMult,
      maxHp: player.maxHp,
      hp: player.hp,
    };
    upgrade.apply(stats);
    player.dmgMult = stats.dmgMult;
    player.rateMult = stats.rateMult;
    player.projBonus = stats.projBonus;
    player.pierceBonus = stats.pierceBonus;
    player.projSpeedMult = stats.projSpeedMult;
    player.moveMult = stats.moveMult;
    player.maxHp = stats.maxHp;
    player.hp = stats.hp;
  }

  private damagePlayer(player: Player, amount: number, ownerId: string): void {
    if (!player.alive) return;
    const absorbed = Math.min(player.shield, amount);
    player.shield -= absorbed;
    player.hp -= amount - absorbed;
    if (player.hp <= 0) this.killPlayer(player, ownerId);
  }

  private killPlayer(player: Player, ownerId = ""): void {
    if (!player.alive) return;
    player.hp = 0;
    player.alive = false;
    if (ownerId && ownerId !== player.id) this.awardKill(ownerId, 25);
  }

  private checkEnd(): void {
    const result = matchEndCheck(this.state.players.values(), this.state.timeLeft <= 0);
    if (result.ended) {
      this.state.phase = "ended";
      this.state.winnerId = result.winnerId;
      this.input = { moveX: 0, moveY: 0, aimX: 1, aimY: 0, firing: false };
      this.stop();
      this.emit("ended", { winnerId: result.winnerId });
    }
  }

  private removeProjectile(id: string): void {
    this.state.projectiles.delete(id);
    this.previousProjectileHits.delete(id);
    this.projectileOrigins.delete(id);
  }

  /** Emit the one lifecycle event every projectile removal must have. */
  private emitImpact(projectile: Projectile, reason: ImpactEvent["reason"], directHitId = ""): ImpactEvent {
    const impact: ImpactEvent = {
      projectileId: projectile.id,
      x: projectile.x,
      y: projectile.y,
      vx: projectile.vx,
      vy: projectile.vy,
      weapon: getWeapon(projectile.kind).id as ImpactEvent["weapon"],
      reason,
      ...(directHitId ? { directHitId } : {}),
      splashRadius: projectile.splashRadius,
    };
    this.emit("impact", impact);
    return impact;
  }

  private id(prefix: string): string {
    this.nextId += 1;
    return `practice-${prefix}-${this.nextId}`;
  }

  private emit(type: string, message: unknown): void {
    for (const callback of this.handlers.get(type) ?? []) callback(message);
  }
}
