import { describe, expect, it } from "vitest";
import { EPIC_LOOT, STARTER_WEAPON, WEAPONS, weaponMuzzleOrigin } from "@neon/shared";

describe("six-archetype arsenal", () => {
  it("keeps the authoritative IDs exact and alias-free", () => {
    expect(Object.keys(WEAPONS)).toEqual([
      "pistol",
      "shotgun",
      "rifle",
      "smg",
      "flamethrower",
      "rocket",
    ]);
    expect(STARTER_WEAPON).toBe("pistol");
    expect(EPIC_LOOT).toEqual(["shotgun", "rifle", "smg", "flamethrower", "rocket"]);
  });

  it("encodes each requested combat profile", () => {
    expect(WEAPONS.pistol.attack).toBe("bullet");
    expect(WEAPONS.shotgun.attack).toBe("spread");
    expect(WEAPONS.shotgun.projectileCount).toBe(3);
    expect(WEAPONS.rifle.damage).toBeGreaterThan(WEAPONS.pistol.damage * 3);
    expect(WEAPONS.smg.cooldown).toBeLessThan(WEAPONS.pistol.cooldown);
    expect(WEAPONS.flamethrower.attack).toBe("flame");
    expect(WEAPONS.flamethrower.coneDeg).toBeGreaterThan(0);
    expect(WEAPONS.rocket.attack).toBe("rocket");
    expect(WEAPONS.rocket.splashRadius).toBeGreaterThan(0);
  });

  it("keeps every barrel endpoint on the aim line and outside the actor", () => {
    for (const weapon of Object.values(WEAPONS)) {
      const point = weaponMuzzleOrigin(100, 200, 3, 4, weapon.id, 18);
      const dx = point.x - 100;
      const dy = point.y - 200;
      const alongAim = (dx * 3 + dy * 4) / 5;
      const lateral = (dx * -4 + dy * 3) / 5;
      expect(alongAim).toBeGreaterThan(18);
      expect(Math.abs(lateral - weapon.muzzleLateral)).toBeLessThan(1e-6);
      expect(Number.isFinite(point.x)).toBe(true);
      expect(Number.isFinite(point.y)).toBe(true);
    }
  });
});
