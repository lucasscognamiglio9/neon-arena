/**
 * Shared visual vocabulary for the DOM overlays and Phaser HUD.
 *
 * The arena is a night-time play surface, not a dashboard: surfaces stay
 * opaque, edges stay crisp, and accents communicate state instead of adding
 * ambient decoration. Keep these values in one place when a new overlay is
 * added so the lobby, upgrade sheet and end screen read as one game.
 */
export const UI_COLORS = {
  bg: "#070a0f",
  surface: "#101820",
  surfaceRaised: "#17232b",
  surfaceDeep: "#0c1218",
  ink: "#eef7f5",
  muted: "#a7b9bc",
  quiet: "#718487",
  line: "#33464b",
  lineStrong: "#597175",
  cyan: "#5ee7f2",
  green: "#b8f24a",
  amber: "#ffd166",
  red: "#ff5b70",
  violet: "#bd9aff",
} as const;

export const UI_FONT = {
  body: '"DejaVu Sans", "Segoe UI", system-ui, sans-serif',
  display: '"DejaVu Sans Condensed", "Arial Narrow", "Segoe UI", sans-serif',
  mono: '"DejaVu Sans Mono", "SFMono-Regular", Consolas, monospace',
} as const;

/** CSS variables consumed by DOM-created overlays. */
export function uiCssVars(): string {
  return [
    `--ui-bg:${UI_COLORS.bg}`,
    `--ui-surface:${UI_COLORS.surface}`,
    `--ui-surface-raised:${UI_COLORS.surfaceRaised}`,
    `--ui-surface-deep:${UI_COLORS.surfaceDeep}`,
    `--ui-ink:${UI_COLORS.ink}`,
    `--ui-muted:${UI_COLORS.muted}`,
    `--ui-quiet:${UI_COLORS.quiet}`,
    `--ui-line:${UI_COLORS.line}`,
    `--ui-line-strong:${UI_COLORS.lineStrong}`,
    `--ui-cyan:${UI_COLORS.cyan}`,
    `--ui-green:${UI_COLORS.green}`,
    `--ui-amber:${UI_COLORS.amber}`,
    `--ui-red:${UI_COLORS.red}`,
    `--ui-violet:${UI_COLORS.violet}`,
    `--ui-font-body:${UI_FONT.body}`,
    `--ui-font-display:${UI_FONT.display}`,
    `--ui-font-mono:${UI_FONT.mono}`,
  ].join(";");
}

