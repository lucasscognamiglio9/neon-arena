# Neon Arena — Visual Atlas

The standalone visual workshop is served by the client Vite app:

1. From the repository root, run `npm run dev:client`.
2. Open [http://localhost:5173/atlas.html](http://localhost:5173/atlas.html).

The route is separate from gameplay and uses the real procedural renderers:
`PixelSpriteView`, `ProjectileView`, `ZoneBackground`, and `Props`. It has no
generated image assets or external runtime dependencies.

Controls:

- The inventory opens as a searchable thumbnail gallery. Category buttons,
  `←`/`→`, and `1`–`7` keep navigation fast even on a phone; `/` focuses search.
- The `STATE × FACING` matrix covers every state (`ready`, `charging`, `hit`,
  `dead`, `invulnerable`) and all eight facings. Entity-specific profiles give
  rushers a fast stride, tanks a deliberate turn, and powers a quick rune pulse.
- Scrub the timeline, choose playback speed, pause with `Space`, use `.` for a
  frame step (or the ‹/› buttons), and rewind with `↶`. The renderer exposes
  `setAnimationTime`/`setTimelinePosition` so the same frame is reproducible.
- Edit principal color, weapon glyph, scale, FX/ambient visibility, backdrop,
  and an explicit A/B comparison entry. Copy or download a JSON capture; every
  control is encoded in the URL (`entry`, `animation`, `facing`, `state`, `t`,
  material and compare fields), so reload and browser back/forward restore it.
- Keyboard controls remain available when focus is outside a form field. Focus
  rings, labelled matrix cells, live status text, and responsive layout cover
  keyboard and mobile use. The raw-file fallback explains why `/atlas.html`
  must be served by Vite/Preview/Vercel.

The catalog and animation profile tables are intentionally Phaser-free in
`client/src/atlas/catalog.ts` and `client/src/render/spriteInventory.ts`, so
coverage and profile completeness can be tested without opening a browser.
