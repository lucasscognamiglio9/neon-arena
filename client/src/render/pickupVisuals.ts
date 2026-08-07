/** Phaser-free pickup art contract.  Shape and motion carry meaning before color. */

export type PickupVisualKind = "health" | "shield";

export interface PickupVisualSpec {
  readonly kind: PickupVisualKind;
  readonly name: string;
  readonly silhouette: readonly string[];
  readonly accent: number;
  readonly halo: number;
  readonly pulseHz: number;
  readonly feedback: "plus" | "shield-burst";
}

const PICKUPS: Record<PickupVisualKind, PickupVisualSpec> = {
  health: {
    kind: "health",
    name: "Salud · Asclepio",
    // Marble votive box with an unmistakable cross, never just a green orb.
    silhouette: [".oooooo.", ".mmmmmm.", ".mm.ggmm", ".mggggmm", ".mm.ggmm", ".mmmmmm.", ".oooooo."],
    accent: 0x37e05a,
    halo: 0xd7ffe0,
    pulseHz: 1.4,
    feedback: "plus",
  },
  shield: {
    kind: "shield",
    name: "Escudo · Aspis",
    // Hexagonal aspis silhouette with a central boss and laurel cut-outs.
    silhouette: ["...oo...", ".oommoo.", "ommllmmo", "ommmmmmo", "ommmmmmo", ".ommmmo.", "..ommo..", "...oo..."],
    accent: 0x3b9dff,
    halo: 0xc6e5ff,
    pulseHz: 0.8,
    feedback: "shield-burst",
  },
};

export const PICKUP_VISUALS: Readonly<Record<PickupVisualKind, PickupVisualSpec>> = PICKUPS;

export function pickupVisualFor(kind: string | undefined): PickupVisualSpec {
  return (kind && PICKUPS[kind as PickupVisualKind]) || PICKUPS.health;
}

export const PICKUP_VISUAL_KINDS: readonly PickupVisualKind[] = ["health", "shield"];
