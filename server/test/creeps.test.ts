import { describe, it, expect } from "vitest";
import { rollCreepType, getCreepType, CREEP_TYPES } from "@neon/shared";

describe("getCreepType", () => {
  it("devuelve el tipo pedido", () => {
    expect(getCreepType("tank").hp).toBe(CREEP_TYPES.tank.hp);
  });
  it("cae a grunt si el kind no existe", () => {
    expect(getCreepType("???").kind).toBe("grunt");
  });
  it("tank rebalanceado: hp 36, xp 18", () => {
    expect(CREEP_TYPES.tank.hp).toBe(36);
    expect(CREEP_TYPES.tank.xp).toBe(18);
  });
  it("elite existe con sus stats", () => {
    const elite = getCreepType("elite");
    expect(elite.kind).toBe("elite");
    expect(elite.hp).toBe(16);
    expect(elite.speed).toBe(120);
    expect(elite.damage).toBe(12);
    expect(elite.radius).toBe(14);
    expect(elite.color).toBe(0xff00ff);
    expect(elite.xp).toBe(9);
  });
});

describe("rollCreepType", () => {
  it("oleada 0: casi siempre grunt", () => {
    expect(rollCreepType(0, () => 0.9)).toBe("grunt");
  });
  it("oleada 0: sin elite (pElite=0)", () => {
    // en oleada 0 pElite=0, pTank=0, pRusher=0.05 -> rnd 0 cae en rusher
    expect(rollCreepType(0, () => 0)).toBe("rusher");
  });
  it("rnd bajo en oleada alta da elite", () => {
    // en oleada 20 pElite=0.15 -> rnd 0 cae en elite
    expect(rollCreepType(20, () => 0)).toBe("elite");
  });
  it("rnd justo arriba de pElite en oleada alta da tank", () => {
    // en oleada 20 pElite=0.15, pTank=0.2 -> rnd 0.16 cae en tank
    expect(rollCreepType(20, () => 0.16)).toBe("tank");
  });
  it("la probabilidad de rusher crece con la oleada", () => {
    // en oleada 10 pElite=0.10, pTank=0.12, pRusher=0.25
    // -> rnd 0.3 supera elite+tank (0.22) y cae en rusher (<0.47)
    expect(rollCreepType(10, () => 0.3)).toBe("rusher");
  });
});
