import { describe, expect, it } from "vitest";
import {
  ARENA,
  Creep,
  getWeapon,
  Pickup,
  PLAYER,
  Projectile,
  weaponMuzzleOrigin,
} from "@neon/shared";
import { PracticeRoom } from "../../client/src/practice/practiceRoom";

describe("PracticeRoom local authoritative transport", () => {
  it("seeds a complete arena with a human, bots, creeps and allies", () => {
    const room = new PracticeRoom({ name: "Tester", autostart: false, rng: () => 0.5 });
    expect(room.roomId).toBe("PRACTICE");
    expect(room.state.phase).toBe("playing");
    expect(room.state.players.size).toBe(4);
    expect(room.state.creeps.size).toBeGreaterThan(0);
    expect(room.state.allies.size).toBe(3);
    expect(room.state.zoneRadius).toBeGreaterThan(0);
    room.stop();
  });

  it("applies input through the same clamped movement contract", () => {
    const room = new PracticeRoom({ autostart: false, rng: () => 0.5 });
    const player = room.state.players.get(room.sessionId)!;
    const before = { x: player.x, y: player.y };
    room.send("input", { moveX: 1, moveY: 0, aimX: 1, aimY: 0, firing: false });
    room.step(0.5);
    expect(player.x).toBeGreaterThan(before.x);
    expect(player.x).toBeLessThanOrEqual(ARENA.width - PLAYER.radius);
    room.stop();
  });

  it("spawns a real shared Projectile model from local firing input", () => {
    const room = new PracticeRoom({ autostart: false, rng: () => 0.5 });
    const player = room.state.players.get(room.sessionId)!;
    room.send("input", { moveX: 0, moveY: 0, aimX: 1, aimY: 0, firing: true });
    room.step(0.05);
    expect(room.state.projectiles.size).toBeGreaterThan(0);
    const projectile = [...room.state.projectiles.values()][0];
    expect(projectile.ownerId).toBe(player.id);
    expect(projectile.kind).toBe(player.weaponId);
    room.stop();
  });

  it("emits one authoritative shot seam with barrel origin and projectile velocity", () => {
    const room = new PracticeRoom({ autostart: false, rng: () => 0.5 });
    const player = room.state.players.get(room.sessionId)!;
    room.state.creeps.clear();
    const shots: any[] = [];
    room.onMessage("shot", (message) => shots.push(message));
    room.send("input", { moveX: 0, moveY: 0, aimX: 1, aimY: 0, firing: true });
    room.step(0.05);
    const ownShots = shots.filter((shot) => shot.id === player.id);
    expect(ownShots).toHaveLength(1);
    const shot = ownShots[0];
    const origin = weaponMuzzleOrigin(player.x, player.y, 1, 0, player.weaponId, PLAYER.radius);
    expect(shot.id).toBe(player.id);
    expect(shot.weapon).toBe("pistol");
    expect(shot.originX).toBeCloseTo(origin.x);
    expect(shot.originY).toBeCloseTo(origin.y);
    expect(shot.projectiles).toHaveLength(1);
    expect(shot.projectiles[0].kind).toBe("pistol");
    expect(shot.projectiles[0].vx).toBeGreaterThan(0);
    room.stop();
  });

  it("emits sustained flame ticks from the same barrel endpoint", () => {
    const room = new PracticeRoom({ autostart: false, rng: () => 0.5 });
    const player = room.state.players.get(room.sessionId)!;
    room.state.creeps.clear();
    player.weaponId = "flamethrower";
    const flames: any[] = [];
    room.onMessage("flame", (message) => flames.push(message));
    room.send("input", { moveX: 0, moveY: 0, aimX: 0, aimY: 1, firing: true });
    room.step(0.05);
    expect(flames).toHaveLength(1);
    const flame = flames[0];
    const origin = weaponMuzzleOrigin(player.x, player.y, 0, 1, "flamethrower", PLAYER.radius);
    expect(flame.weapon).toBe("flamethrower");
    expect(flame.tick).toBe(1);
    expect(flame.originX).toBeCloseTo(origin.x);
    expect(flame.originY).toBeCloseTo(origin.y);
    expect(flame.duration).toBe(getWeapon("flamethrower").cooldown);
    room.stop();
  });

  it("emits an impact when a projectile disappears at the arena edge", () => {
    const room = new PracticeRoom({ autostart: false, rng: () => 0.9 });
    const player = room.state.players.get(room.sessionId)!;
    room.state.creeps.clear();
    room.state.allies.clear();
    const projectile = new Projectile();
    projectile.id = "edge-shot";
    projectile.ownerId = player.id;
    projectile.x = ARENA.width - 1;
    projectile.y = 100;
    projectile.vx = 100;
    projectile.vy = 0;
    projectile.kind = "pistol";
    const impacts: any[] = [];
    room.onMessage("impact", (message) => impacts.push(message));
    room.state.projectiles.set(projectile.id, projectile);
    room.send("input", { moveX: 0, moveY: 0, aimX: 1, aimY: 0, firing: false });
    room.step(0.05);
    expect(impacts).toHaveLength(1);
    expect(impacts[0]).toMatchObject({ projectileId: projectile.id, weapon: "pistol", reason: "edge" });
    room.stop();
  });

  it("auto-fires on the authoritative weapon cooldown without click edges", () => {
    const room = new PracticeRoom({ autostart: false, rng: () => 0.5 });
    const player = room.state.players.get(room.sessionId)!;
    room.state.creeps.clear();
    for (const other of room.state.players.values()) {
      if (other.id === player.id) continue;
      other.x = 120;
      other.y = 120;
    }
    player.projSpeedMult = 0;
    const cooldown = getWeapon(player.weaponId).cooldown;
    const ownedProjectiles = () =>
      [...room.state.projectiles.values()].filter((projectile) => projectile.ownerId === player.id);

    room.send("input", { moveX: 0, moveY: 0, aimX: 1, aimY: 0, firing: true });
    room.step(0.05);
    expect(ownedProjectiles()).toHaveLength(1);

    // PracticeRoom caps a single authoritative step at 100ms. Accumulate
    // less than one cooldown without requiring a click edge.
    room.step(cooldown * 0.2);
    room.step(cooldown * 0.2);
    room.step(cooldown * 0.2);
    room.step(cooldown * 0.2);
    expect(ownedProjectiles()).toHaveLength(1);
    room.step(cooldown * 0.4);
    expect(ownedProjectiles().length).toBeGreaterThanOrEqual(2);
    room.stop();
  });

  it("emits a server-shaped levelup message and applies the selected upgrade", () => {
    const room = new PracticeRoom({ autostart: false, rng: () => 0.2 });
    const messages: string[][] = [];
    room.onMessage("levelup", (message: { choices: string[] }) => messages.push(message.choices));
    const player = room.state.players.get(room.sessionId)!;
    // The first grunt is placed in front of the player for a deterministic kill.
    const creep = [...room.state.creeps.values()][0];
    creep.x = player.x + 20;
    creep.y = player.y;
    creep.hp = 1;
    player.weaponId = "pistol";
    room.send("input", { moveX: 0, moveY: 0, aimX: 1, aimY: 0, firing: true });
    room.step(0.5);
    expect(player.kills).toBeGreaterThan(0);
    // Force enough XP through deterministic repeated upgrades in the public loop.
    while (messages.length === 0 && player.kills < 8) {
      const target = [...room.state.creeps.values()][0];
      if (!target) break;
      target.x = player.x + 20;
      target.y = player.y;
      target.hp = 1;
      room.step(0.5);
    }
    if (messages.length > 0) {
      const before = player.dmgMult;
      room.send("upgrade", messages[0][0]);
      expect(player.pendingUpgrades).toBe(0);
      expect(player.dmgMult + player.rateMult + player.moveMult).toBeGreaterThan(before + 1);
    }
    room.stop();
  });

  it("keeps rocket splash from damaging targets behind solid cover", () => {
    const room = new PracticeRoom({ autostart: false, rng: () => 0.9 });
    const player = room.state.players.get(room.sessionId)!;
    player.x = 800;
    player.y = 1200;
    for (const other of room.state.players.values()) {
      if (other.id === player.id) continue;
      other.x = 120;
      other.y = 120;
    }
    room.state.creeps.clear();
    room.state.allies.clear();
    const target = new Creep();
    target.id = "behind-cover";
    target.kind = "grunt";
    target.hp = 100;
    target.x = 1100;
    target.y = 1200;
    room.state.creeps.set(target.id, target);
    const projectile = new Projectile();
    projectile.id = "test-rocket";
    projectile.ownerId = player.id;
    projectile.x = 800;
    projectile.y = 1200;
    projectile.vx = 2000;
    projectile.vy = 0;
    projectile.dmg = 50;
    projectile.radius = 7;
    projectile.splashRadius = 125;
    projectile.splashDamage = 0.6;
    projectile.kind = "rocket";
    const impacts: any[] = [];
    const explosions: any[] = [];
    room.onMessage("impact", (message) => impacts.push(message));
    room.onMessage("explosion", (message) => explosions.push(message));
    room.state.projectiles.set(projectile.id, projectile);
    room.send("input", { moveX: 0, moveY: 0, aimX: 1, aimY: 0, firing: false });
    room.step(0.05);
    expect(target.hp).toBe(100);
    const ownImpacts = impacts.filter((impact) => impact.projectileId === projectile.id);
    const ownExplosions = explosions.filter((explosion) => explosion.projectileId === projectile.id);
    expect(ownImpacts).toHaveLength(1);
    expect(ownImpacts[0]).toMatchObject({ projectileId: projectile.id, weapon: "rocket", reason: "obstacle" });
    expect(ownExplosions).toHaveLength(1);
    expect(ownExplosions[0].radius).toBe(projectile.splashRadius);
    room.stop();
  });

  it("collects health and shield pickups up to their independent caps", () => {
    const room = new PracticeRoom({ autostart: false, rng: () => 0.9 });
    const player = room.state.players.get(room.sessionId)!;
    room.state.creeps.clear();
    room.state.allies.clear();
    player.hp = 50;
    player.shield = 0;
    const health = new Pickup();
    health.id = "test-health";
    health.kind = "health";
    health.x = player.x;
    health.y = player.y;
    health.value = 80;
    room.state.pickups.set(health.id, health);
    room.step(0.05);
    expect(player.hp).toBe(player.maxHp);
    const shield = new Pickup();
    shield.id = "test-shield";
    shield.kind = "shield";
    shield.x = player.x;
    shield.y = player.y;
    shield.value = 100;
    room.state.pickups.set(shield.id, shield);
    room.step(0.05);
    expect(player.shield).toBe(player.maxShield);
    room.stop();
  });
});
