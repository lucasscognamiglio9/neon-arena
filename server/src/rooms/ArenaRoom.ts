import Colyseus from "colyseus";
import type { Client } from "colyseus";
const { Room } = Colyseus;
import {
  ArenaState,
  Player,
  Creep,
  Ally,
  Loot,
  Pickup,
  Projectile,
  InputMessage,
  ARENA,
  PLAYER,
  ARENA_MAXR,
  distToCenter,
  biasedPoint,
  MAP_OBSTACLES,
  pointInObstacle,
  moveClampedWithObstacles,
  randomMapPoint,
  segmentHitsObstacle,
  weaponMuzzleOrigin,
  type FlameEvent,
  type ImpactEvent,
  type ExplosionEvent,
  type ShotEvent,
} from "@neon/shared";
import {
  getWeapon,
  STARTER_WEAPON,
  applyUpgrade,
  rollUpgrades,
  getCreepType,
  rollCreepType,
  ALLY,
  EPIC_LOOT,
  type UpgradeStats,
} from "@neon/shared";
import { loadProfile, saveName, unlockWeapon } from "../persistence.js";
import {
  normalize,
  nearestTarget,
  assistedAim,
  gainXp,
  matchEndCheck,
  computeShots,
  coneHits,
  meleeArcHits,
  segCircleHit,
  botDecision,
  shrinkRadius,
  type CombatMods,
  type Vec,
} from "../sim.js";

const MIN_PLAYERS = 4; // se rellena con FillerBots hasta este número
const MAX_CLIENTS = 8;
const AIM_ASSIST = 0.35;
const MATCH_DURATION = Number(process.env.MATCH_DURATION ?? 180); // seg
const PLAYER_KILL_XP = 25; // XP por matar a otro jugador
const MAX_PROJECTILES = 80; // tope de proyectiles vivos (perf)
const MAX_CREEPS = 80; // tope de creeps vivos
const LOOT_TTL = 30; // seg que un loot queda en el mapa antes de despawnear
const PICKUP_TTL = 35;
const MAX_PICKUPS = 5;
const RESET_DELAY = 6000; // ms tras endMatch hasta reiniciar la sala
// Players no longer spawn flush against the world edge: at mobile zoom the
// camera bounds would otherwise place the sprite half outside the viewport.
const PLAYER_SPAWN_MARGIN = 180;
// armas que llevan los FillerBots (para mostrar variedad)
const BOT_WEAPONS = ["pistol", "shotgun", "smg", "rifle", "flamethrower", "rocket"];

let nid = 0;
const uid = (p: string) => `${p}${nid++}`;

interface Ctl {
  input: InputMessage;
  fireTimer: number;
  offered: string[]; // ids de upgrades ofrecidos en el último level-up
  strafeSign: number; // lado del strafe del bot (+1/-1)
  strafeTimer: number; // cuándo invertir el strafe
}

export class ArenaRoom extends Room<ArenaState> {
  maxClients = MAX_CLIENTS;
  private ctl = new Map<string, Ctl>();
  private spawnTimer = 0;
  private lootTimer = 8; // primer loot a los 8s
  // creeps ya golpeados por cada proyectil (para pierce sin doble-hit)
  private projHits = new Map<string, Set<string>>();
  // A projectile is rendered at its barrel endpoint, but its first swept
  // segment starts at the actor center so point-blank targets cannot be skipped
  // when a long rocket/rifle barrel extends past them.
  private projectileOrigins = new Map<string, { x: number; y: number }>();
  // deviceId persistente por sesión (solo humanos)
  private deviceIds = new Map<string, string>();
  // tiempo restante (seg) antes de despawnear cada loot
  private lootTtl = new Map<string, number>();
  private pickupTimer = 4;
  private pickupSequence = 0;
  private pickupTtl = new Map<string, number>();
  private eventSequence = 0;

  onCreate() {
    this.setState(new ArenaState());
    this.state.phase = "playing";
    this.state.timeLeft = MATCH_DURATION;
    this.state.zoneRadius = ARENA_MAXR; // el anillo arranca cubriendo todo

    this.onMessage("input", (client, msg: InputMessage) => {
      const c = this.ctl.get(client.sessionId);
      if (c) c.input = msg;
    });

    this.onMessage("upgrade", (client, id: string) => {
      this.chooseUpgrade(client.sessionId, id);
    });

    this.setSimulationInterval((dtMs) => this.tick(dtMs / 1000), 1000 / ARENA.tickRate);
  }

  onJoin(client: Client, opts: { name?: string; deviceId?: string }) {
    const deviceId = opts?.deviceId ?? "";
    const name = opts?.name ?? "Anon";
    this.deviceIds.set(client.sessionId, deviceId);
    const profile = loadProfile(deviceId, name);
    saveName(deviceId, name);
    this.spawnPlayer(client.sessionId, name, false);
    this.ensureFillers();
    // mandar la colección desbloqueada al cliente
    client.send("profile", { collection: profile.collection });
  }

  onLeave(client: Client) {
    this.state.players.delete(client.sessionId);
    this.ctl.delete(client.sessionId);
    this.deviceIds.delete(client.sessionId);
    this.ensureFillers();
  }

  private spawnPlayer(id: string, name: string, isBot: boolean) {
    const p = new Player();
    p.id = id;
    p.name = name;
    p.isBot = isBot;
    const spawn = randomMapPoint(Math.random, PLAYER_SPAWN_MARGIN, MAP_OBSTACLES);
    p.x = spawn.x;
    p.y = spawn.y;
    p.hp = PLAYER.baseHp;
    p.maxHp = PLAYER.baseHp;
    p.shield = 0;
    p.maxShield = 60;
    p.weaponId = isBot
      ? BOT_WEAPONS[Math.floor(Math.random() * BOT_WEAPONS.length)]
      : STARTER_WEAPON;
    this.state.players.set(id, p);
    this.ctl.set(id, {
      input: { moveX: 0, moveY: 0, aimX: 1, aimY: 0, firing: false },
      fireTimer: 0,
      offered: [],
      strafeSign: Math.random() < 0.5 ? 1 : -1,
      strafeTimer: 1.5,
    });
  }

  // Mantiene el lobby lleno con FillerBots (relleno cuando faltan humanos).
  private ensureFillers() {
    const humans = [...this.state.players.values()].filter((p) => !p.isBot).length;
    let bots = [...this.state.players.values()].filter((p) => p.isBot);
    const want = Math.max(0, MIN_PLAYERS - humans);
    while (bots.length < want) {
      this.spawnPlayer(uid("bot_"), `Bot-${bots.length + 1}`, true);
      bots = [...this.state.players.values()].filter((p) => p.isBot);
    }
    while (bots.length > want) {
      const b = bots.pop()!;
      this.state.players.delete(b.id);
      this.ctl.delete(b.id);
      this.deviceIds.delete(b.id);
    }
  }

  private tick(dt: number) {
    if (this.state.phase !== "playing") return;
    this.shrinkZone(dt);
    this.driveBots(dt);
    this.movePlayers(dt);
    this.spawnCreeps(dt);
    this.ensureAllies();
    this.moveCreeps(dt);
    this.moveAllies(dt);
    this.fireWeapons(dt);
    this.moveProjectiles(dt);
    this.spawnLoot(dt);
    this.spawnPickups(dt);
    this.checkPickups();
    this.checkEnd(dt);
  }

  // IA de FillerBots: cazan creeps (kiteando si son ranged), enfrentan jugadores
  // si no hay creeps cerca, y vagan si no hay nada.
  private driveBots(dt: number) {
    const SENSE = 800;
    for (const p of this.state.players.values()) {
      if (!p.isBot || !p.alive) continue;
      const c = this.ctl.get(p.id)!;
      const weapon = getWeapon(p.weaponId);

      // objetivo: creep más cercano dentro del rango de sentido; si no, jugador enemigo
      const target = this.pickBotTarget(p, SENSE);

      // invertir el strafe cada tanto para que no sea robótico
      c.strafeTimer -= dt;
      if (c.strafeTimer <= 0) {
        c.strafeSign *= -1;
        c.strafeTimer = 1.2 + Math.random();
      }

      if (!target) {
        // vagar
        if (Math.random() < 0.03) {
          const d = normalize(Math.random() * 2 - 1, Math.random() * 2 - 1);
          c.input.moveX = d.x;
          c.input.moveY = d.y;
        }
        c.input.firing = false;
        continue;
      }

      const act = botDecision(
        {
          x: p.x,
          y: p.y,
          weaponKind: weapon.kind,
          preferredRange: weapon.kind === "ranged" ? 340 : 0,
          target,
        },
        c.strafeSign
      );
      c.input.moveX = act.moveX;
      c.input.moveY = act.moveY;
      c.input.aimX = act.aimX;
      c.input.aimY = act.aimY;
      c.input.firing = act.fire;
    }
  }

  private pickBotTarget(p: Player, sense: number): Vec | null {
    const cid = nearestTarget(p, this.state.creeps.values(), sense);
    if (cid) {
      const cr = this.state.creeps.get(cid)!;
      return { x: cr.x, y: cr.y };
    }
    const enemies = [...this.state.players.values()].filter(
      (o) => o.id !== p.id && o.alive
    );
    const eid = nearestTarget(p, enemies, sense);
    if (eid) {
      const e = this.state.players.get(eid)!;
      return { x: e.x, y: e.y };
    }
    return null;
  }

  private movePlayers(dt: number) {
    for (const p of this.state.players.values()) {
      if (!p.alive) continue;
      const c = this.ctl.get(p.id);
      if (!c) continue;
      const dir = normalize(c.input.moveX, c.input.moveY);
      if (c.input.moveX !== 0 || c.input.moveY !== 0) {
        const speed = PLAYER.baseSpeed * p.moveMult;
        const np = moveClampedWithObstacles(p, dir, speed, dt, ARENA, PLAYER.radius, MAP_OBSTACLES);
        p.x = np.x;
        p.y = np.y;
      }
    }
  }

  // Contrae el anillo (battle-royale) según el tiempo transcurrido y daña a
  // quienes quedan afuera. El daño se aplica a humanos y bots por igual.
  private shrinkZone(dt: number) {
    const frac = this.state.timeLeft / MATCH_DURATION; // 1 (inicio) -> 0 (fin)
    this.state.zoneRadius = shrinkRadius(frac, ARENA_MAXR);
    const ZONE_DPS = 12;
    for (const p of this.state.players.values()) {
      if (!p.alive) continue;
      if (distToCenter(p.x, p.y) > this.state.zoneRadius) {
        this.damagePlayer(p, ZONE_DPS * dt, "");
      }
    }
  }

  private spawnCreeps(dt: number) {
    this.spawnTimer -= dt;
    if (this.spawnTimer > 0) return;
    this.spawnTimer = 1.5;
    if (this.state.creeps.size > MAX_CREEPS) return;
    this.state.wave += 1;
    for (let i = 0; i < 4; i++) {
      const cr = new Creep();
      cr.id = uid("cr_");
      cr.kind = rollCreepType(this.state.wave);
      cr.hp = getCreepType(cr.kind).hp;
      // los creeps duros custodian el centro caliente; todos respetan cover.
      let cp = randomMapPoint(Math.random, getCreepType(cr.kind).radius, MAP_OBSTACLES);
      if (cr.kind === "tank" || cr.kind === "elite") {
        const biased = biasedPoint(0.6);
        if (!pointInObstacle(biased.x, biased.y, getCreepType(cr.kind).radius, MAP_OBSTACLES)) cp = biased;
      }
      cr.x = cp.x;
      cr.y = cp.y;
      this.state.creeps.set(cr.id, cr);
    }
  }

  private moveCreeps(dt: number) {
    // los creeps atacan a jugadores Y a allies (lo más cercano)
    const targets: Array<{ x: number; y: number; isAlly: boolean; ref: Player | Ally }> = [];
    for (const p of this.state.players.values()) {
      if (p.alive) targets.push({ x: p.x, y: p.y, isAlly: false, ref: p });
    }
    for (const a of this.state.allies.values()) {
      targets.push({ x: a.x, y: a.y, isAlly: true, ref: a });
    }
    if (targets.length === 0) return;

    for (const cr of this.state.creeps.values()) {
      const type = getCreepType(cr.kind);
      let best = targets[0];
      let bestD = Infinity;
      for (const t of targets) {
        const d = (t.x - cr.x) ** 2 + (t.y - cr.y) ** 2;
        if (d < bestD) {
          bestD = d;
          best = t;
        }
      }
      const dir = normalize(best.x - cr.x, best.y - cr.y);
      const next = moveClampedWithObstacles(cr, dir, type.speed, dt, ARENA, type.radius, MAP_OBSTACLES);
      cr.x = next.x;
      cr.y = next.y;
      // contacto -> daño
      const reach = best.isAlly ? ALLY.radius : PLAYER.radius;
      if (bestD < (reach + type.radius) ** 2) {
        if (best.isAlly) {
          const a = best.ref as Ally;
          a.hp -= type.damage * dt;
          if (a.hp <= 0) this.state.allies.delete(a.id);
        } else {
          this.damagePlayer(best.ref as Player, type.damage * dt, "");
        }
      }
    }
  }

  // Mantiene ~ALLY.count allies vivos (reaparecen si mueren).
  private ensureAllies() {
    while (this.state.allies.size < ALLY.count) {
      const a = new Ally();
      a.id = uid("ally_");
      const spawn = randomMapPoint(Math.random, ALLY.radius, MAP_OBSTACLES);
      a.x = spawn.x;
      a.y = spawn.y;
      a.hp = ALLY.hp;
      a.maxHp = ALLY.hp;
      this.state.allies.set(a.id, a);
    }
  }

  // Allies cazan al creep más cercano y lo dañan por contacto. Neutrales a jugadores.
  private moveAllies(dt: number) {
    for (const a of this.state.allies.values()) {
      const cid = nearestTarget(a, this.state.creeps.values(), 99999);
      const cr = cid ? this.state.creeps.get(cid) : null;
      if (!cr) continue;
      const type = getCreepType(cr.kind);
      const dir = normalize(cr.x - a.x, cr.y - a.y);
      const next = moveClampedWithObstacles(a, dir, ALLY.speed, dt, ARENA, ALLY.radius, MAP_OBSTACLES);
      a.x = next.x;
      a.y = next.y;
      const dx = cr.x - a.x;
      const dy = cr.y - a.y;
      if (dx * dx + dy * dy < (ALLY.radius + type.radius) ** 2) {
        cr.hp -= ALLY.damage * dt;
        if (cr.hp <= 0) this.state.creeps.delete(cr.id); // allies no dan XP a jugadores
      }
    }
  }

  private modsOf(p: Player): CombatMods {
    return {
      damageMult: p.dmgMult,
      projectileBonus: p.projBonus,
      pierceBonus: p.pierceBonus,
      speedMult: p.projSpeedMult,
    };
  }

  private fireWeapons(dt: number) {
    const creeps = [...this.state.creeps.values()];
    for (const p of this.state.players.values()) {
      if (!p.alive) continue;
      const c = this.ctl.get(p.id)!;
      c.fireTimer -= dt;
      const weapon = getWeapon(p.weaponId);

      // apuntado asistido al creep más cercano dentro del alcance del arma
      const tid = nearestTarget(p, creeps, weapon.range);
      const t = tid ? this.state.creeps.get(tid) : null;
      const aim = assistedAim(
        { x: c.input.aimX, y: c.input.aimY },
        t ? normalize(t.x - p.x, t.y - p.y) : null,
        AIM_ASSIST
      );
      p.aimX = aim.x;
      p.aimY = aim.y;

      const wantsFire = c.input.firing || p.isBot;
      if (c.fireTimer > 0 || !wantsFire) continue;
      // los bots solo gastan disparo si hay a quién pegarle
      if (p.isBot && !t) continue;
      c.fireTimer = weapon.cooldown / p.rateMult;

      if (weapon.attack === "flame") {
        this.fireFlame(p, weapon, aim);
        continue;
      }

      // cap de proyectiles vivos: no spawnea más este disparo (perf)
      if (this.state.projectiles.size >= MAX_PROJECTILES) continue;
      const shots = computeShots(weapon, aim.x, aim.y, this.modsOf(p), this.state.timeLeft + p.x * 0.001);
      const origin = weaponMuzzleOrigin(p.x, p.y, aim.x, aim.y, weapon.id, PLAYER.radius);
      const projectileEvents: ShotEvent["projectiles"] = [];
      const shotId = uid("shot_");
      for (const s of shots) {
        const pr = new Projectile();
        pr.id = uid("p_");
        pr.ownerId = p.id;
        pr.x = origin.x;
        pr.y = origin.y;
        this.projectileOrigins.set(pr.id, { x: p.x, y: p.y });
        pr.vx = s.vx;
        pr.vy = s.vy;
        pr.dmg = s.dmg;
        pr.pierce = s.pierce;
        pr.radius = s.radius;
        pr.splashRadius = s.splashRadius;
        pr.splashDamage = s.splashDamage;
        pr.kind = weapon.id;
        this.state.projectiles.set(pr.id, pr);
        projectileEvents.push({
          id: pr.id,
          kind: weapon.id as ShotEvent["weapon"],
          vx: pr.vx,
          vy: pr.vy,
          radius: pr.radius,
          splashRadius: pr.splashRadius,
        });
      }
      this.broadcast("shot", {
        id: p.id,
        shotId,
        x: p.x,
        y: p.y,
        originX: origin.x,
        originY: origin.y,
        aimX: aim.x,
        aimY: aim.y,
        weapon: weapon.id as ShotEvent["weapon"],
        projectiles: projectileEvents,
      } satisfies ShotEvent);
    }
  }

  private fireFlame(p: Player, weapon: ReturnType<typeof getWeapon>, aim: { x: number; y: number }) {
    const targetIds = coneHits(p, aim.x, aim.y, weapon.range, weapon.coneDeg ?? 40, this.state.creeps.values());
    for (const id of targetIds) {
      const cr = this.state.creeps.get(id);
      if (!cr || segmentHitsObstacle(p.x, p.y, cr.x, cr.y, 0, MAP_OBSTACLES)) continue;
      cr.hp -= weapon.damage * p.dmgMult;
      if (cr.hp <= 0) {
        this.state.creeps.delete(cr.id);
        this.awardKill(p.id, getCreepType(cr.kind).xp);
      }
    }
    const enemies = [...this.state.players.values()].filter((other) => other.id !== p.id && other.alive);
    for (const id of coneHits(p, aim.x, aim.y, weapon.range, weapon.coneDeg ?? 40, enemies)) {
      const enemy = this.state.players.get(id);
      if (enemy && !segmentHitsObstacle(p.x, p.y, enemy.x, enemy.y, PLAYER.radius, MAP_OBSTACLES)) {
        this.damagePlayer(enemy, weapon.damage * p.dmgMult, p.id);
      }
    }
    const origin = weaponMuzzleOrigin(p.x, p.y, aim.x, aim.y, weapon.id, PLAYER.radius);
    this.broadcast("flame", {
      id: p.id,
      tick: ++this.eventSequence,
      x: p.x,
      y: p.y,
      originX: origin.x,
      originY: origin.y,
      aimX: aim.x,
      aimY: aim.y,
      range: weapon.range,
      coneDeg: weapon.coneDeg ?? 40,
      duration: weapon.cooldown,
      weapon: "flamethrower",
    } satisfies FlameEvent);
  }

  private swingMelee(p: Player, weapon: ReturnType<typeof getWeapon>, aim: { x: number; y: number }) {
    const dmg = weapon.damage * p.dmgMult;
    // pega a creeps en el arco
    const creepHits = meleeArcHits(p, aim.x, aim.y, weapon, this.state.creeps.values());
    for (const id of creepHits) {
      const cr = this.state.creeps.get(id);
      if (!cr) continue;
      cr.hp -= dmg;
      if (cr.hp <= 0) {
        this.state.creeps.delete(id);
        this.awardKill(p.id, getCreepType(cr.kind).xp);
      }
    }
    // pega a jugadores enemigos en el arco (PvP)
    const enemies = [...this.state.players.values()].filter(
      (o) => o.id !== p.id && o.alive
    );
    for (const id of meleeArcHits(p, aim.x, aim.y, weapon, enemies)) {
      const o = this.state.players.get(id);
      if (o) this.damagePlayer(o, dmg, p.id);
    }
    // evento para que el cliente dibuje el arco
    this.broadcast("melee", {
      id: p.id,
      x: p.x,
      y: p.y,
      aimX: aim.x,
      aimY: aim.y,
      range: weapon.range ?? 70,
      arcDeg: weapon.arcDeg ?? 90,
      weapon: weapon.id,
    });
  }

  private moveProjectiles(dt: number) {
    for (const pr of this.state.projectiles.values()) {
      const spawnOrigin = this.projectileOrigins.get(pr.id);
      const ax = spawnOrigin?.x ?? pr.x;
      const ay = spawnOrigin?.y ?? pr.y;
      this.projectileOrigins.delete(pr.id);
      pr.x += pr.vx * dt;
      pr.y += pr.vy * dt;
      if (pr.x < 0 || pr.y < 0 || pr.x > ARENA.width || pr.y > ARENA.height) {
        this.emitImpact(pr, "edge");
        this.killProjectile(pr.id);
        continue;
      }
      if (segmentHitsObstacle(ax, ay, pr.x, pr.y, pr.radius, MAP_OBSTACLES)) {
        this.explodeProjectile(pr, "", "obstacle");
        this.killProjectile(pr.id);
        continue;
      }
      const hitSet = this.projHits.get(pr.id) ?? new Set<string>();
      let consumed = false;
      for (const cr of this.state.creeps.values()) {
        if (hitSet.has(cr.id)) continue; // ya lo atravesó
        // colisión barrida del tramo recorrido este tick
        const radius = getCreepType(cr.kind).radius;
        if (segCircleHit(ax, ay, pr.x, pr.y, cr.x, cr.y, radius + pr.radius)) {
          cr.hp -= pr.dmg;
          hitSet.add(cr.id);
          if (cr.hp <= 0) {
            this.state.creeps.delete(cr.id);
            this.awardKill(pr.ownerId, getCreepType(cr.kind).xp);
          }
          if (pr.splashRadius > 0) {
            this.explodeProjectile(pr, cr.id);
            consumed = true;
            break;
          }
          if (pr.pierce <= 0) {
            this.emitImpact(pr, "entity", cr.id);
            consumed = true;
            break;
          }
          pr.pierce -= 1; // atraviesa y sigue
        }
      }
      // colisión contra jugadores enemigos (PvP a distancia)
      if (!consumed) {
        for (const pl of this.state.players.values()) {
          if (pl.id === pr.ownerId || !pl.alive || hitSet.has(pl.id)) continue;
          if (segCircleHit(ax, ay, pr.x, pr.y, pl.x, pl.y, PLAYER.radius + pr.radius)) {
            this.damagePlayer(pl, pr.dmg, pr.ownerId);
            hitSet.add(pl.id);
            if (pr.splashRadius > 0) {
              this.explodeProjectile(pr, pl.id);
              consumed = true;
              break;
            }
            if (pr.pierce <= 0) {
              this.emitImpact(pr, "entity", pl.id);
              consumed = true;
              break;
            }
            pr.pierce -= 1;
          }
        }
      }
      if (consumed) {
        this.killProjectile(pr.id);
      } else {
        this.projHits.set(pr.id, hitSet);
      }
    }
  }

  private killProjectile(id: string) {
    this.state.projectiles.delete(id);
    this.projHits.delete(id);
    this.projectileOrigins.delete(id);
  }

  /** Emit the one lifecycle event every projectile removal must have. */
  private emitImpact(pr: Projectile, reason: ImpactEvent["reason"], directHitId = ""): ImpactEvent {
    const impact: ImpactEvent = {
      projectileId: pr.id,
      x: pr.x,
      y: pr.y,
      vx: pr.vx,
      vy: pr.vy,
      weapon: getWeapon(pr.kind).id as ImpactEvent["weapon"],
      reason,
      ...(directHitId ? { directHitId } : {}),
      splashRadius: pr.splashRadius,
    };
    this.broadcast("impact", impact);
    return impact;
  }

  private explodeProjectile(pr: Projectile, directHitId = "", reason: ImpactEvent["reason"] = "entity") {
    const impact = this.emitImpact(pr, reason, directHitId);
    if (pr.splashRadius <= 0 || pr.splashDamage <= 0) return;
    const radius2 = pr.splashRadius * pr.splashRadius;
    const splashDamage = pr.dmg * pr.splashDamage;
    for (const cr of this.state.creeps.values()) {
      if (cr.id === directHitId) continue;
      const dx = cr.x - pr.x;
      const dy = cr.y - pr.y;
      if (dx * dx + dy * dy > radius2) continue;
      if (segmentHitsObstacle(pr.x, pr.y, cr.x, cr.y, 0, MAP_OBSTACLES)) continue;
      cr.hp -= splashDamage;
      if (cr.hp <= 0) {
        this.state.creeps.delete(cr.id);
        this.awardKill(pr.ownerId, getCreepType(cr.kind).xp);
      }
    }
    for (const pl of this.state.players.values()) {
      if (!pl.alive || pl.id === pr.ownerId || pl.id === directHitId) continue;
      const dx = pl.x - pr.x;
      const dy = pl.y - pr.y;
      if (dx * dx + dy * dy <= radius2 && !segmentHitsObstacle(pr.x, pr.y, pl.x, pl.y, 0, MAP_OBSTACLES)) {
        this.damagePlayer(pl, splashDamage, pr.ownerId);
      }
    }
    this.broadcast("explosion", {
      ...impact,
      radius: pr.splashRadius,
    } satisfies ExplosionEvent);
  }

  // Cada tanto tira un arma épica en el mapa (hasta un máximo a la vez).
  // Los loot sin recoger despawnean tras LOOT_TTL segundos.
  private spawnLoot(dt: number) {
    this.expireLoot(dt);
    this.lootTimer -= dt;
    if (this.lootTimer > 0 || this.state.loot.size >= 3) return;
    this.lootTimer = 10;
    const l = new Loot();
    l.id = uid("loot_");
    l.weaponId = EPIC_LOOT[Math.floor(Math.random() * EPIC_LOOT.length)];
    // Riesgo/recompensa: preferimos el centro caliente, pero nunca dentro de
    // una construcción sólida; el fallback se muestrea con el mismo mapa.
    const biased = biasedPoint(0.7);
    const lp = pointInObstacle(biased.x, biased.y, 16, MAP_OBSTACLES)
      ? randomMapPoint(Math.random, 16, MAP_OBSTACLES)
      : biased;
    l.x = lp.x;
    l.y = lp.y;
    this.state.loot.set(l.id, l);
    this.lootTtl.set(l.id, LOOT_TTL);
  }

  // Descuenta el TTL de cada loot y borra los que vencieron.
  private expireLoot(dt: number) {
    for (const [id, ttl] of this.lootTtl) {
      const left = ttl - dt;
      if (left <= 0) {
        this.state.loot.delete(id);
        this.lootTtl.delete(id);
      } else {
        this.lootTtl.set(id, left);
      }
    }
  }

  private spawnPickups(dt: number) {
    for (const [id, ttl] of this.pickupTtl) {
      const left = ttl - dt;
      if (left <= 0) {
        this.state.pickups.delete(id);
        this.pickupTtl.delete(id);
      } else {
        this.pickupTtl.set(id, left);
      }
    }
    this.pickupTimer -= dt;
    if (this.pickupTimer > 0 || this.state.pickups.size >= MAX_PICKUPS) return;
    this.pickupTimer = 8;
    const pickup = new Pickup();
    pickup.id = uid("pickup_");
    pickup.kind = this.pickupSequence % 2 === 0 ? "health" : "shield";
    this.pickupSequence += 1;
    pickup.value = pickup.kind === "health" ? 30 : 35;
    const spawn = randomMapPoint(Math.random, 16, MAP_OBSTACLES);
    pickup.x = spawn.x;
    pickup.y = spawn.y;
    this.state.pickups.set(pickup.id, pickup);
    this.pickupTtl.set(pickup.id, PICKUP_TTL);
  }

  // El jugador que pisa un loot lo equipa (y desbloquea en su Colección — Slice 4b).
  private checkPickups() {
    for (const l of this.state.loot.values()) {
      for (const p of this.state.players.values()) {
        if (!p.alive) continue;
        const dx = p.x - l.x;
        const dy = p.y - l.y;
        if (dx * dx + dy * dy < (PLAYER.radius + 16) ** 2) {
          p.weaponId = l.weaponId;
          this.state.loot.delete(l.id);
          this.lootTtl.delete(l.id);
          if (!p.isBot) {
            const deviceId = this.deviceIds.get(p.id) ?? "";
            const isNew = unlockWeapon(deviceId, l.weaponId); // desbloqueo permanente
            const client = this.clients.find((cl) => cl.sessionId === p.id);
            client?.send("pickup", { weaponId: l.weaponId, x: l.x, y: l.y, isNew });
          }
          break;
        }
      }
    }
    for (const pickup of this.state.pickups.values()) {
      for (const p of this.state.players.values()) {
        if (!p.alive) continue;
        const dx = p.x - pickup.x;
        const dy = p.y - pickup.y;
        if (dx * dx + dy * dy >= (PLAYER.radius + 16) ** 2) continue;
        if (pickup.kind === "health") {
          if (p.hp >= p.maxHp) continue;
          p.hp = Math.min(p.maxHp, p.hp + pickup.value);
        } else {
          if (p.shield >= p.maxShield) continue;
          p.shield = Math.min(p.maxShield, p.shield + pickup.value);
        }
        this.state.pickups.delete(pickup.id);
        this.pickupTtl.delete(pickup.id);
        if (!p.isBot) {
          const client = this.clients.find((cl) => cl.sessionId === p.id);
          client?.send("pickup", {
            kind: pickup.kind,
            value: pickup.value,
            x: pickup.x,
            y: pickup.y,
          });
        }
        break;
      }
    }
  }

  private awardKill(ownerId: string, xp = 5) {
    const p = this.state.players.get(ownerId);
    if (!p) return;
    const before = p.level;
    const r = gainXp(p.level, p.xp, xp);
    p.level = r.level;
    p.xp = r.xp;
    p.kills += 1;
    const gained = p.level - before;
    for (let i = 0; i < gained; i++) this.onLevelUp(p);
  }

  private onLevelUp(p: Player) {
    if (p.isBot) {
      // los bots eligen un upgrade al azar al instante
      this.applyToPlayer(p, rollUpgrades(1)[0]);
      return;
    }
    p.pendingUpgrades += 1;
    const choices = rollUpgrades(3);
    const c = this.ctl.get(p.id);
    if (c) c.offered = choices;
    // mensaje no-bloqueante: el cliente muestra las 3 opciones
    const client = this.clients.find((cl) => cl.sessionId === p.id);
    client?.send("levelup", { level: p.level, choices });
  }

  private chooseUpgrade(id: string, upgradeId: string) {
    const p = this.state.players.get(id);
    const c = this.ctl.get(id);
    if (!p || !c || p.pendingUpgrades <= 0) return;
    if (!c.offered.includes(upgradeId)) return; // solo lo ofrecido
    this.applyToPlayer(p, upgradeId);
    p.pendingUpgrades -= 1;
    c.offered = [];
  }

  // Sincroniza Player <-> UpgradeStats, aplica el upgrade y escribe de vuelta.
  private applyToPlayer(p: Player, upgradeId: string) {
    const s: UpgradeStats = {
      dmgMult: p.dmgMult,
      rateMult: p.rateMult,
      projBonus: p.projBonus,
      pierceBonus: p.pierceBonus,
      projSpeedMult: p.projSpeedMult,
      moveMult: p.moveMult,
      maxHp: p.maxHp,
      hp: p.hp,
    };
    applyUpgrade(s, upgradeId);
    p.dmgMult = s.dmgMult;
    p.rateMult = s.rateMult;
    p.projBonus = s.projBonus;
    p.pierceBonus = s.pierceBonus;
    p.projSpeedMult = s.projSpeedMult;
    p.moveMult = s.moveMult;
    p.maxHp = s.maxHp;
    p.hp = s.hp;
  }

  private damagePlayer(p: Player, amount: number, by: string) {
    if (!p.alive) return;
    const absorbed = Math.min(p.shield, amount);
    p.shield -= absorbed;
    p.hp -= amount - absorbed;
    if (p.hp <= 0) {
      p.hp = 0;
      p.alive = false;
      // crédito de kill si lo mató otro jugador (no creeps, no auto-daño)
      if (by && by !== p.id) this.awardKill(by, PLAYER_KILL_XP);
    }
  }

  private checkEnd(dt: number) {
    if (this.state.phase !== "playing") return;
    this.state.timeLeft = Math.max(0, this.state.timeLeft - dt);

    // solo los HUMANOS deciden el fin; por tiempo gana el de más kills
    const r = matchEndCheck(this.state.players.values(), this.state.timeLeft <= 0);
    if (r.ended) this.endMatch(r.winnerId);
  }

  private endMatch(winnerId: string) {
    this.state.phase = "ended";
    this.state.winnerId = winnerId;
    this.state.timeLeft = 0;
    // auto-reset: la sala revive sola tras unos segundos de pantalla de fin
    this.clock.setTimeout(() => this.resetMatch(), RESET_DELAY);
  }

  // Reinicia la sala para una partida nueva: limpia el mundo, resetea a los
  // humanos conectados y vuelve a llenar de FillerBots.
  private resetMatch() {
    // limpiar todo el mundo efímero
    this.state.creeps.clear();
    this.state.projectiles.clear();
    this.state.allies.clear();
    this.state.loot.clear();
    this.state.pickups.clear();
    this.projHits.clear();
    this.projectileOrigins.clear();
    this.lootTtl.clear();
    this.pickupTtl.clear();

    // sacar a todos los bots (se rellenan al final con ensureFillers)
    for (const p of [...this.state.players.values()]) {
      if (!p.isBot) continue;
      this.state.players.delete(p.id);
      this.ctl.delete(p.id);
      this.deviceIds.delete(p.id);
    }

    // resetear a cada jugador humano conectado a su estado base
    for (const p of this.state.players.values()) {
      p.hp = PLAYER.baseHp;
      p.maxHp = PLAYER.baseHp;
      p.shield = 0;
      p.maxShield = 60;
      p.alive = true;
      p.level = 1;
      p.xp = 0;
      p.kills = 0;
      p.pendingUpgrades = 0;
      p.dmgMult = 1;
      p.rateMult = 1;
      p.projBonus = 0;
      p.pierceBonus = 0;
      p.projSpeedMult = 1;
      p.moveMult = 1;
      p.weaponId = STARTER_WEAPON;
      const spawn = randomMapPoint(Math.random, PLAYER_SPAWN_MARGIN, MAP_OBSTACLES);
      p.x = spawn.x;
      p.y = spawn.y;
      const c = this.ctl.get(p.id);
      if (c) {
        c.input = { moveX: 0, moveY: 0, aimX: 1, aimY: 0, firing: false };
        c.fireTimer = 0;
        c.offered = [];
      }
    }

    // resetear timers y estado de la partida
    this.spawnTimer = 0;
    this.lootTimer = 8;
    this.pickupTimer = 4;
    this.pickupSequence = 0;
    this.state.wave = 0;
    this.state.winnerId = "";
    this.state.timeLeft = MATCH_DURATION;
    this.state.phase = "playing";

    this.ensureFillers();
  }
}
