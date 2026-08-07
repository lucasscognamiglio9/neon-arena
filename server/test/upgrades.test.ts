import { describe, it, expect } from "vitest";
import {
  applyUpgrade,
  rollUpgrades,
  UPGRADES,
  type UpgradeStats,
} from "@neon/shared";

const fresh = (): UpgradeStats => ({
  dmgMult: 1,
  rateMult: 1,
  projBonus: 0,
  pierceBonus: 0,
  projSpeedMult: 1,
  moveMult: 1,
  maxHp: 100,
  hp: 50,
});

describe("applyUpgrade", () => {
  it("dmg sube el multiplicador de daño", () => {
    const s = applyUpgrade(fresh(), "dmg");
    expect(s.dmgMult).toBeCloseTo(1.25);
  });
  it("multishot suma un proyectil", () => {
    expect(applyUpgrade(fresh(), "multishot").projBonus).toBe(1);
  });
  it("hp sube el máximo y cura sin pasarse", () => {
    const s = applyUpgrade(fresh(), "hp");
    expect(s.maxHp).toBe(125);
    expect(s.hp).toBe(75);
  });
  it("id desconocido no rompe nada", () => {
    const s = applyUpgrade(fresh(), "noexiste");
    expect(s.dmgMult).toBe(1);
  });
});

describe("rollUpgrades", () => {
  it("devuelve n upgrades distintos", () => {
    const choices = rollUpgrades(3, () => 0); // siempre toma el primero del pool restante
    expect(choices).toHaveLength(3);
    expect(new Set(choices).size).toBe(3);
  });
  it("nunca pide más de los que hay", () => {
    const choices = rollUpgrades(99);
    expect(choices.length).toBe(UPGRADES.length);
    expect(new Set(choices).size).toBe(UPGRADES.length);
  });
});
