/** Phaser-free query reader used by the Visual Atlas bootstrap and tests. */
export interface AtlasQueryState {
  readonly filter: string;
  readonly entry?: string;
  readonly animation?: string;
  readonly facing?: string;
  readonly state?: string;
  readonly scale?: string;
  readonly speed?: string;
  readonly timeline?: string;
  readonly color?: string;
  readonly weapon?: string;
  readonly backdrop?: string;
  readonly compareWith?: string;
  readonly compare?: string;
  readonly paused?: string;
  readonly effects?: string;
}

/**
 * Parse a location search string without turning absent numeric params into
 * zero (`Number(null)`) or an absent filter into the literal string `null`.
 */
export function parseAtlasQuery(search: string): AtlasQueryState {
  const params = new URLSearchParams(search);
  return {
    filter: params.get("filter") ?? "all",
    entry: params.get("entry") ?? undefined,
    animation: params.get("animation") ?? undefined,
    facing: params.get("facing") ?? undefined,
    state: params.get("state") ?? undefined,
    scale: params.get("scale") ?? undefined,
    speed: params.get("speed") ?? undefined,
    timeline: params.get("t") ?? undefined,
    color: params.get("color") ?? undefined,
    weapon: params.get("weapon") ?? undefined,
    backdrop: params.get("backdrop") ?? undefined,
    compareWith: params.get("compareWith") ?? undefined,
    compare: params.has("compare") ? params.get("compare") ?? "" : undefined,
    paused: params.has("paused") ? params.get("paused") ?? "" : undefined,
    effects: params.has("fx") ? params.get("fx") ?? "" : undefined,
  };
}
