import { describe, it, expect } from "vitest";
import {
  normalize,
  moveClamped,
  nearestTarget,
  assistedAim,
  gainXp,
  lastManStanding,
  computeShots,
  meleeArcHits,
  segCircleHit,
  botDecision,
  winnerByKills,
  matchEndCheck,
  shrinkRadius,
  NO_MODS,
} from "../src/sim.js";

describe("normalize", () => {
  it("devuelve vector unitario", () => {
    const v = normalize(3, 4);
    expect(Math.hypot(v.x, v.y)).toBeCloseTo(1);
  });
  it("vector cero cae a (1,0)", () => {
    expect(normalize(0, 0)).toEqual({ x: 1, y: 0 });
  });
});

describe("moveClamped", () => {
  const bounds = { width: 100, height: 100 };
  it("clampa contra el borde considerando el radio", () => {
    const p = moveClamped({ x: 95, y: 50 }, { x: 1, y: 0 }, 220, 1, bounds, 18);
    expect(p.x).toBe(82); // 100 - 18
  });
  it("no baja del borde inferior", () => {
    const p = moveClamped({ x: 5, y: 5 }, { x: -1, y: -1 }, 220, 1, bounds, 18);
    expect(p.x).toBe(18);
    expect(p.y).toBe(18);
  });
});

describe("nearestTarget", () => {
  it("elige el más cercano dentro de rango", () => {
    const targets = [
      { id: "a", x: 100, y: 0 },
      { id: "b", x: 10, y: 0 },
    ];
    expect(nearestTarget({ x: 0, y: 0 }, targets, 500)).toBe("b");
  });
  it("null si nada está en rango", () => {
    const targets = [{ id: "a", x: 1000, y: 0 }];
    expect(nearestTarget({ x: 0, y: 0 }, targets, 50)).toBeNull();
  });
});

describe("assistedAim", () => {
  it("sin target devuelve el apuntado crudo normalizado", () => {
    const v = assistedAim({ x: 0, y: 2 }, null, 0.5);
    expect(v).toEqual({ x: 0, y: 1 });
  });
  it("assist=1 hace snap total al target", () => {
    const v = assistedAim({ x: 1, y: 0 }, { x: 0, y: 1 }, 1);
    expect(v.x).toBeCloseTo(0);
    expect(v.y).toBeCloseTo(1);
  });
});

describe("gainXp", () => {
  it("sube de nivel al cruzar el umbral", () => {
    const r = gainXp(1, 0, 999);
    expect(r.level).toBeGreaterThan(1);
    expect(r.leveledUp).toBe(true);
  });
  it("acumula sin subir si no alcanza", () => {
    const r = gainXp(1, 0, 1);
    expect(r.level).toBe(1);
    expect(r.leveledUp).toBe(false);
    expect(r.xp).toBe(1);
  });
});

describe("computeShots", () => {
  it("un solo proyectil dispara hacia el apuntado", () => {
    const shots = computeShots(
      { damage: 5, projectileSpeed: 100, projectileCount: 1 },
      1,
      0
    );
    expect(shots).toHaveLength(1);
    expect(shots[0].vx).toBeCloseTo(100);
    expect(shots[0].vy).toBeCloseTo(0);
  });
  it("abanico genera N proyectiles centrados en el apuntado", () => {
    const shots = computeShots(
      { damage: 4, projectileSpeed: 100, projectileCount: 3, spreadDeg: 90 },
      1,
      0
    );
    expect(shots).toHaveLength(3);
    // el del medio va recto
    expect(shots[1].vy).toBeCloseTo(0);
    // los extremos se abren simétricamente
    expect(shots[0].vy).toBeCloseTo(-shots[2].vy);
  });
  it("360° reparte parejo en todo el círculo", () => {
    const shots = computeShots(
      { damage: 9, projectileSpeed: 100, projectileCount: 4, spreadDeg: 360 },
      1,
      0
    );
    expect(shots).toHaveLength(4);
  });
  it("los mods suman proyectiles, daño y pierce", () => {
    const shots = computeShots(
      { damage: 10, projectileSpeed: 100, projectileCount: 1, pierce: 0 },
      1,
      0,
      { ...NO_MODS, projectileBonus: 2, damageMult: 2, pierceBonus: 3 }
    );
    expect(shots).toHaveLength(3);
    expect(shots[0].dmg).toBe(20);
    expect(shots[0].pierce).toBe(3);
  });
});

describe("meleeArcHits", () => {
  const w = { damage: 12, range: 70, arcDeg: 90 };
  it("pega a lo que está adelante dentro del arco y rango", () => {
    const hits = meleeArcHits({ x: 0, y: 0 }, 1, 0, w, [
      { id: "front", x: 50, y: 0 },
    ]);
    expect(hits).toEqual(["front"]);
  });
  it("no pega a lo que está detrás", () => {
    const hits = meleeArcHits({ x: 0, y: 0 }, 1, 0, w, [
      { id: "back", x: -50, y: 0 },
    ]);
    expect(hits).toEqual([]);
  });
  it("no pega fuera de rango", () => {
    const hits = meleeArcHits({ x: 0, y: 0 }, 1, 0, w, [
      { id: "far", x: 500, y: 0 },
    ]);
    expect(hits).toEqual([]);
  });
});

describe("segCircleHit (colisión barrida)", () => {
  it("detecta un creep que el tramo atravesaría (anti-tunneling)", () => {
    // proyectil va de x=0 a x=60 en un tick; creep en x=30 (entre medio)
    expect(segCircleHit(0, 0, 60, 0, 30, 0, 18)).toBe(true);
  });
  it("no detecta si el tramo pasa lejos", () => {
    expect(segCircleHit(0, 0, 60, 0, 30, 100, 18)).toBe(false);
  });
  it("detecta contacto en el extremo final", () => {
    expect(segCircleHit(0, 0, 10, 0, 20, 0, 18)).toBe(true);
  });
});

describe("botDecision", () => {
  const dot = (a: { moveX: number; moveY: number }, tx: number, ty: number) =>
    a.moveX * tx + a.moveY * ty;

  it("sin objetivo no dispara ni se mueve", () => {
    const a = botDecision(
      { x: 0, y: 0, weaponKind: "ranged", preferredRange: 350, target: null },
      1
    );
    expect(a.fire).toBe(false);
    expect(a.moveX).toBe(0);
    expect(a.moveY).toBe(0);
  });
  it("melee carga hacia el objetivo y golpea", () => {
    const a = botDecision(
      { x: 0, y: 0, weaponKind: "melee", preferredRange: 0, target: { x: 100, y: 0 } },
      1
    );
    expect(a.fire).toBe(true);
    expect(dot(a, 1, 0)).toBeGreaterThan(0.9); // va hacia el target
  });
  it("ranged lejos se acerca", () => {
    const a = botDecision(
      { x: 0, y: 0, weaponKind: "ranged", preferredRange: 100, target: { x: 1000, y: 0 } },
      1
    );
    expect(dot(a, 1, 0)).toBeGreaterThan(0.9);
  });
  it("ranged demasiado cerca se aleja", () => {
    const a = botDecision(
      { x: 0, y: 0, weaponKind: "ranged", preferredRange: 400, target: { x: 50, y: 0 } },
      1
    );
    expect(dot(a, 1, 0)).toBeLessThan(-0.9); // retrocede
  });
  it("ranged a distancia preferida strafea (perpendicular)", () => {
    const a = botDecision(
      { x: 0, y: 0, weaponKind: "ranged", preferredRange: 100, target: { x: 100, y: 0 } },
      1
    );
    expect(Math.abs(dot(a, 1, 0))).toBeLessThan(0.1); // ni acerca ni aleja
    expect(Math.abs(a.moveY)).toBeGreaterThan(0.9); // se mueve de costado
  });
});

describe("winnerByKills", () => {
  it("devuelve el de más kills", () => {
    expect(
      winnerByKills([
        { id: "a", kills: 2 },
        { id: "b", kills: 7 },
        { id: "c", kills: 5 },
      ])
    ).toBe("b");
  });
  it("vacío devuelve string vacío", () => {
    expect(winnerByKills([])).toBe("");
  });
});

describe("lastManStanding", () => {
  it("termina con un ganador cuando queda uno vivo", () => {
    const r = lastManStanding([
      { id: "a", alive: true },
      { id: "b", alive: false },
    ]);
    expect(r.ended).toBe(true);
    expect(r.winnerId).toBe("a");
  });
  it("no termina con dos vivos", () => {
    const r = lastManStanding([
      { id: "a", alive: true },
      { id: "b", alive: true },
    ]);
    expect(r.ended).toBe(false);
  });
  it("no termina con un solo jugador (todavía no empezó la competencia)", () => {
    const r = lastManStanding([{ id: "a", alive: true }]);
    expect(r.ended).toBe(false);
  });
});

describe("shrinkRadius (anillo que se cierra)", () => {
  it("al inicio (frac 1) el anillo cubre todo el radio máximo", () => {
    expect(shrinkRadius(1, 1000)).toBe(1000);
  });
  it("al final (frac 0) el anillo queda en maxR * minFrac (0.30 por defecto)", () => {
    expect(shrinkRadius(0, 1000)).toBeCloseTo(300);
  });
  it("a mitad de partida interpola linealmente", () => {
    // frac 0.5 -> entre 300 y 1000 -> 650
    expect(shrinkRadius(0.5, 1000)).toBeCloseTo(650);
  });
  it("es monótono: menos tiempo restante => anillo menor o igual", () => {
    let prev = Infinity;
    for (let frac = 1; frac >= 0; frac -= 0.1) {
      const r = shrinkRadius(frac, 1000);
      expect(r).toBeLessThanOrEqual(prev + 1e-9);
      prev = r;
    }
  });
  it("respeta un minFrac custom", () => {
    expect(shrinkRadius(0, 1000, 0.5)).toBeCloseTo(500);
  });
  it("clampa frac fuera de [0,1]", () => {
    expect(shrinkRadius(2, 1000)).toBe(1000); // no excede maxR
    expect(shrinkRadius(-1, 1000)).toBeCloseTo(300); // no baja del piso
  });
});

describe("matchEndCheck", () => {
  it("no termina con un solo humano vivo (aunque mueran los bots)", () => {
    const r = matchEndCheck(
      [
        { id: "h", isBot: false, alive: true, kills: 0 },
        { id: "b1", isBot: true, alive: false, kills: 3 },
        { id: "b2", isBot: true, alive: false, kills: 1 },
      ],
      false
    );
    expect(r.ended).toBe(false);
  });
  it("termina cuando el único humano muere (sin ganador)", () => {
    const r = matchEndCheck(
      [
        { id: "h", isBot: false, alive: false, kills: 0 },
        { id: "b1", isBot: true, alive: true, kills: 0 },
      ],
      false
    );
    expect(r.ended).toBe(true);
    expect(r.winnerId).toBe("");
  });
  it("con dos humanos termina al quedar uno vivo, gana el vivo", () => {
    const r = matchEndCheck(
      [
        { id: "a", isBot: false, alive: true, kills: 0 },
        { id: "b", isBot: false, alive: false, kills: 0 },
        { id: "bot", isBot: true, alive: true, kills: 0 },
      ],
      false
    );
    expect(r.ended).toBe(true);
    expect(r.winnerId).toBe("a");
  });
  it("por timeUp gana el humano con más kills (ignora bots)", () => {
    const r = matchEndCheck(
      [
        { id: "a", isBot: false, alive: true, kills: 2 },
        { id: "b", isBot: false, alive: true, kills: 5 },
        { id: "bot", isBot: true, alive: true, kills: 99 },
      ],
      true
    );
    expect(r.ended).toBe(true);
    expect(r.winnerId).toBe("b");
  });
  it("los bots no cuentan para el fin (2 humanos vivos no termina)", () => {
    const r = matchEndCheck(
      [
        { id: "a", isBot: false, alive: true, kills: 0 },
        { id: "b", isBot: false, alive: true, kills: 0 },
        { id: "bot", isBot: true, alive: false, kills: 0 },
      ],
      false
    );
    expect(r.ended).toBe(false);
  });
});
