// Upgrades in-match (se eligen al subir de nivel). Data-driven y aplicación pura.

export interface UpgradeStats {
  dmgMult: number;
  rateMult: number;
  projBonus: number;
  pierceBonus: number;
  projSpeedMult: number;
  moveMult: number;
  maxHp: number;
  hp: number;
}

export interface Upgrade {
  id: string;
  label: string;
  desc: string;
  apply: (s: UpgradeStats) => void;
}

export const UPGRADES: Upgrade[] = [
  {
    id: "dmg",
    label: "+25% Daño",
    desc: "Pegás más fuerte",
    apply: (s) => (s.dmgMult += 0.25),
  },
  {
    id: "rate",
    label: "+20% Cadencia",
    desc: "Disparás más rápido",
    apply: (s) => (s.rateMult += 0.2),
  },
  {
    id: "multishot",
    label: "+1 Proyectil",
    desc: "Un disparo extra por ataque",
    apply: (s) => (s.projBonus += 1),
  },
  {
    id: "pierce",
    label: "+1 Penetración",
    desc: "Tus disparos atraviesan un enemigo más",
    apply: (s) => (s.pierceBonus += 1),
  },
  {
    id: "projspeed",
    label: "+25% Vel. proyectil",
    desc: "Disparos más rápidos",
    apply: (s) => (s.projSpeedMult += 0.25),
  },
  {
    id: "speed",
    label: "+15% Velocidad",
    desc: "Te movés más rápido",
    apply: (s) => (s.moveMult += 0.15),
  },
  {
    id: "hp",
    label: "+25 Vida máx",
    desc: "Más aguante (y te cura)",
    apply: (s) => {
      s.maxHp += 25;
      s.hp = Math.min(s.maxHp, s.hp + 25);
    },
  },
];

const BY_ID = new Map(UPGRADES.map((u) => [u.id, u]));

export function getUpgrade(id: string): Upgrade | undefined {
  return BY_ID.get(id);
}

// Aplica un upgrade por id sobre los stats (muta y devuelve). No-op si no existe.
export function applyUpgrade(s: UpgradeStats, id: string): UpgradeStats {
  getUpgrade(id)?.apply(s);
  return s;
}

// Elige `n` upgrades distintos al azar. `rnd` inyectable para tests (0..1).
export function rollUpgrades(n: number, rnd: () => number = Math.random): string[] {
  const pool = UPGRADES.map((u) => u.id);
  const out: string[] = [];
  while (out.length < n && pool.length > 0) {
    const i = Math.floor(rnd() * pool.length);
    out.push(pool.splice(i, 1)[0]);
  }
  return out;
}
