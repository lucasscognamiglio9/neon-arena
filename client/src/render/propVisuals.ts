import { MAP_OBSTACLES, type MapObstacle } from "@neon/shared";

/** Phaser-free prop vocabulary and collision/art footprint seam. */
export type PropVisualKind = "column" | "ruin" | "wall" | "statue" | "altar" | "barricade";

export interface PropCoverFootprint {
  readonly id: string;
  readonly kind: Extract<PropVisualKind, "column" | "ruin" | "wall">;
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

export const PROP_COVER_FOOTPRINTS: readonly PropCoverFootprint[] = MAP_OBSTACLES.map((obstacle) => ({
  id: obstacle.id,
  kind: obstacle.kind === "pillar" ? "column" : obstacle.kind === "building" ? "ruin" : "wall",
  x: obstacle.x,
  y: obstacle.y,
  width: obstacle.width,
  height: obstacle.height,
}));

export function propVisualKindForObstacle(obstacle: Pick<MapObstacle, "kind">): PropCoverFootprint["kind"] {
  return obstacle.kind === "pillar" ? "column" : obstacle.kind === "building" ? "ruin" : "wall";
}

