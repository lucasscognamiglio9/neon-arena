import { describe, expect, it } from "vitest";
import {
  PIXEL_SPRITE_INVENTORY,
  SPRITE_ANIMATIONS,
  SPRITE_DIRECTIONS,
  SPRITE_UPGRADE_IDS,
  SPRITE_WEAPON_IDS,
  getSpriteInventory,
  spriteColorFor,
  spriteKindForCreep,
} from "../../client/src/render/spriteInventory";
import { CREEP_TYPES, RARITY_COLOR, WEAPONS } from "@neon/shared";

describe("pixel sprite inventory", () => {
  it("covers every gameplay-facing silhouette and the five animation states", () => {
    expect(PIXEL_SPRITE_INVENTORY.map((entry) => entry.kind)).toEqual([
      "player",
      "grunt",
      "rusher",
      "tank",
      "elite",
      "boss",
      "ally",
      "loot",
      "power",
      "weapon",
    ]);
    expect(SPRITE_ANIMATIONS).toEqual(["idle", "walk", "attack", "hit", "death"]);
    expect(getSpriteInventory("tank")?.directions).toBe(SPRITE_DIRECTIONS);
  });

  it("maps unknown creep kinds to the readable grunt fallback", () => {
    expect(spriteKindForCreep("rusher")).toBe("rusher");
    expect(spriteKindForCreep("unknown-server-kind")).toBe("grunt");
    expect(spriteKindForCreep("ally")).toBe("ally");
  });

  it("keeps weapon and upgrade IDs aligned with shared data", () => {
    expect(SPRITE_WEAPON_IDS).toHaveLength(Object.keys(WEAPONS).length);
    expect(SPRITE_UPGRADE_IDS).toHaveLength(7);
    expect(spriteColorFor("loot", "rifle")).toBe(RARITY_COLOR[WEAPONS.rifle.rarity]);
    expect(spriteColorFor("tank")).toBe(CREEP_TYPES.tank.color);
  });
});
