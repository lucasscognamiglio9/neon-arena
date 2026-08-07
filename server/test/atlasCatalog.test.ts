import { describe, expect, it } from "vitest";
import { UPGRADES, WEAPONS } from "@neon/shared";
import {
  ATLAS_CATEGORIES,
  ATLAS_ENTRIES,
  atlasEntriesForCategory,
  isUrlSafeAtlasId,
  nextAtlasEntryId,
  projectileKindForWeapon,
} from "../../client/src/atlas/catalog";
import {
  PIXEL_SPRITE_INVENTORY,
  SPRITE_ANIMATIONS,
  SPRITE_ANIMATION_PROFILES,
  SPRITE_ANIMATION_PHASES,
  spriteAnimationPhase,
  spriteDeathStage,
  spriteRigPose,
  getSpriteAnimationProfile,
} from "../../client/src/render/spriteInventory";
import { WEAPON_VISUAL_IDS, weaponVisualFor } from "../../client/src/render/weaponVisuals";
import { PICKUP_VISUAL_KINDS, pickupVisualFor } from "../../client/src/render/pickupVisuals";
import { PROP_COVER_FOOTPRINTS } from "../../client/src/render/propVisuals";
import { hazardVisualState } from "../../client/src/render/hazardVisuals";
import { parseAtlasQuery } from "../../client/src/atlas/urlState";

describe("visual atlas catalog", () => {
  it("covers every procedural sprite kind, weapon, upgrade, projectile and environment layer", () => {
    for (const inventory of PIXEL_SPRITE_INVENTORY) {
      expect(ATLAS_ENTRIES.some((entry) => entry.spriteKind === inventory.kind)).toBe(true);
    }
    for (const weapon of Object.values(WEAPONS)) {
      expect(ATLAS_ENTRIES.some((entry) => entry.refId === weapon.id && entry.category === "weapons")).toBe(true);
      expect(ATLAS_ENTRIES.some((entry) => entry.refId === weapon.id && entry.category === "pickups" && entry.spriteKind === "loot")).toBe(true);
      expect(ATLAS_ENTRIES.some((entry) => entry.refId === weapon.id && entry.category === "projectiles")).toBe(true);
    }
    for (const upgrade of UPGRADES) {
      expect(ATLAS_ENTRIES.some((entry) => entry.refId === upgrade.id && entry.category === "upgrades")).toBe(true);
      expect(ATLAS_ENTRIES.some((entry) => entry.refId === upgrade.id && entry.category === "pickups" && entry.spriteKind === "power")).toBe(true);
    }
    expect(atlasEntriesForCategory("environment").map((entry) => entry.id)).toEqual(
      expect.arrayContaining(["env-background", "env-props", "env-map", "env-hazard", "env-cover-columns", "env-cover-ruins"]),
    );
    for (const kind of PICKUP_VISUAL_KINDS) {
      expect(ATLAS_ENTRIES.some((entry) => entry.id === `pickup-${kind}` && entry.refId === kind)).toBe(true);
      expect(pickupVisualFor(kind).silhouette.join("/")).toMatch(/[ogm]/);
    }
  });

  it("keeps projectile previews aligned with ProjectileView's live fallback", () => {
    expect(projectileKindForWeapon("pistol")).toBe("pistol");
    expect(projectileKindForWeapon("shotgun")).toBe("pellet");
    expect(projectileKindForWeapon("rifle")).toBe("beam");
    expect(projectileKindForWeapon("smg")).toBe("smg");
    expect(projectileKindForWeapon("flamethrower")).toBe("flame");
    expect(projectileKindForWeapon("rocket")).toBe("rocket");
    expect(projectileKindForWeapon("unknown")).toBe("pistol");
  });

  it("keeps weapon, pickup, cover and hazard silhouettes legible without Phaser", () => {
    expect(WEAPON_VISUAL_IDS).toHaveLength(6);
    const silhouettes = new Set(WEAPON_VISUAL_IDS.map((id) => weaponVisualFor(id).silhouette.join("/")));
    expect(silhouettes.size).toBe(6);
    for (const id of WEAPON_VISUAL_IDS) {
      const spec = weaponVisualFor(id);
      expect(spec.handPivot[0]).toBeGreaterThanOrEqual(0);
      expect(spec.handPivot[1]).toBeGreaterThanOrEqual(0);
      expect(spec.muzzleReach).toBe(WEAPONS[id].muzzleReach);
      expect(spec.muzzleLateral).toBe(WEAPONS[id].muzzleLateral);
      expect(spec.muzzleCell[0]).toBeGreaterThan(spec.handPivot[0]);
      expect(spec.projectile).toBeTruthy();
      expect(spec.impact).toBeTruthy();
    }
    expect(PROP_COVER_FOOTPRINTS.length).toBeGreaterThan(5);
    expect(PROP_COVER_FOOTPRINTS.every((cover) => cover.width > 0 && cover.height > 0)).toBe(true);
    expect(PROP_COVER_FOOTPRINTS.map((cover) => cover.id)).toContain("north-pillar");
    const hazard = hazardVisualState(250, 600, 400);
    expect(hazard.severity).toBeGreaterThan(0);
    expect(hazard.outsidePattern).toBe("diagonal-chevrons");
  });

  it("keeps stable entries URL-safe and custom IDs collision-free", () => {
    expect(ATLAS_ENTRIES.every((entry) => isUrlSafeAtlasId(entry.id))).toBe(true);
    expect(nextAtlasEntryId([...ATLAS_ENTRIES, { ...ATLAS_ENTRIES[0], id: "custom-3" }])).toBe("custom-4");
    expect(ATLAS_CATEGORIES).toHaveLength(7);
  });

  it("keeps a complete, entity-specific profile for every procedural kind", () => {
    for (const inventory of PIXEL_SPRITE_INVENTORY) {
      const profile = SPRITE_ANIMATION_PROFILES[inventory.kind];
      expect(profile).toBeDefined();
      for (const animation of SPRITE_ANIMATIONS) {
        expect(profile[animation].fps).toBeGreaterThan(0);
        expect(profile[animation].durationMs).toBeGreaterThan(0);
      }
    }
    expect(getSpriteAnimationProfile("rusher", "walk").fps).toBeGreaterThan(
      getSpriteAnimationProfile("tank", "walk").fps,
    );
    expect(getSpriteAnimationProfile("power", "idle").fps).not.toBe(
      getSpriteAnimationProfile("boss", "idle").fps,
    );
  });

  it("keeps a fresh Atlas URL on real defaults", () => {
    const fresh = parseAtlasQuery("");
    expect(fresh.filter).toBe("all");
    expect(fresh.scale).toBeUndefined();
    expect(fresh.speed).toBeUndefined();
    expect(fresh.timeline).toBeUndefined();
    expect(parseAtlasQuery("?filter=characters&scale=1.4")).toMatchObject({ filter: "characters", scale: "1.4" });
  });

  it("exposes more than two perceptual phases per acting cycle", () => {
    expect(SPRITE_ANIMATION_PHASES.idle).toBeGreaterThan(2);
    expect(SPRITE_ANIMATION_PHASES.walk).toBeGreaterThan(2);
    expect(SPRITE_ANIMATION_PHASES.attack).toBeGreaterThan(2);
    expect(SPRITE_ANIMATION_PHASES.hit).toBeGreaterThan(2);
    expect(SPRITE_ANIMATION_PHASES.death).toBeGreaterThan(2);
    for (const kind of PIXEL_SPRITE_INVENTORY.map((entry) => entry.kind)) {
      for (const animation of ["idle", "walk", "attack", "hit", "death"] as const) {
        const duration = getSpriteAnimationProfile(kind, animation).durationMs;
        const signatures = new Set([0, 0.2, 0.4, 0.6, 0.8].map((ratio) => spriteAnimationPhase(kind, animation, duration * ratio)));
        expect(signatures.size).toBeGreaterThan(2);
      }
    }
    const playerDeath = getSpriteAnimationProfile("player", "death").durationMs;
    expect(spriteDeathStage("player", playerDeath * 0.3)).toBeGreaterThan(-1);
    expect(spriteDeathStage("player", playerDeath)).toBe(3);
  });

  it("keeps articulated pose invariants: head counter-rotation, planted feet, hand weapon", () => {
    const duration = getSpriteAnimationProfile("player", "walk").durationMs;
    const leftContact = spriteRigPose("player", "walk", duration * 0.25);
    const rightContact = spriteRigPose("player", "walk", duration * 0.75);
    expect(leftContact.leftUpperLeg.rotation).toBeGreaterThan(0);
    expect(leftContact.rightUpperLeg.rotation).toBeLessThan(0);
    expect(rightContact.leftUpperLeg.rotation).toBeLessThan(0);
    expect(rightContact.rightUpperLeg.rotation).toBeGreaterThan(0);
    expect(leftContact.leftFoot.x).toBe(0);
    expect(leftContact.rightFoot.x).toBe(0);
    expect(leftContact.head.rotation).toBeCloseTo(-leftContact.torso.rotation * 0.9, 8);

    const attack = spriteRigPose("player", "attack", getSpriteAnimationProfile("player", "attack").durationMs * 0.4);
    expect(attack.weapon.parent).toBe("rightHand");
    expect(attack.weapon.x).toBe(attack.rightHand.x);
    expect(attack.weapon.y).toBe(attack.rightHand.y);
  });
});
