# Practice Mode

Practice Mode is the public, static-safe Neon Arena path. It runs the same
`ArenaState`/`Player`/`Creep`/`Projectile` schema models in the browser and
advances a local authoritative loop with deterministic primitives exported
from `shared/src/sim.ts`.

It is deliberately single-player: one local human fights three bots, a horde,
allies, projectiles, loot, the shrinking zone, melee arcs, XP and upgrade
choices. It does not pretend to create a shareable room or multiplayer
connection.

## Runtime selection

- With `VITE_SERVER` configured, the lobby exposes Colyseus create/join plus a
  clearly labelled `PRACTICE · LOCAL` button.
- Without `VITE_SERVER` (the default Vercel static demo), create/join controls
  are disabled and the lobby explains that the arena is local by design. The
  `JUGAR ARENA LOCAL` action starts immediately after onboarding.
- The in-game badge reads `PRACTICE · LOCAL · SIN SERVIDOR`; this is the honest
  boundary users see after entering the arena.

The adapter surface is intentionally Room-shaped (`state`, `sessionId`,
`roomId`, `send`, `onMessage`) so `ArenaScene` keeps its existing render and
feedback pipeline. `PracticeRoom.step()` is public for deterministic tests;
its timer is stopped automatically at match end and on scene shutdown.

## Desktop input contract

Mouse aim is continuous world-space input: move the pointer over the game
canvas and the reticle follows the camera-transformed target. Ranged and melee
weapons auto-fire from their existing authoritative cooldown/rate stats; no
mouse click is required. Auto-fire pauses when the pointer leaves the canvas,
the tab loses focus/visibility, an upgrade or end overlay is open, or the local
player is not in the playing phase. Touch keeps the existing twin-stick rule:
the right stick explicitly aims and fires while held.

## Local Vercel smoke

```bash
npm install
npm run build
npx vite preview --host 127.0.0.1 --config client/vite.config.ts
```

Open `/practice.html` to see the onboarding and start the local match, or `/`
and choose `JUGAR ARENA LOCAL`. No WebSocket server is required.
`client/vercel.json` and the root `vercel.json` preserve static files such as
`/atlas.html` and `/docs/visual-atlas.html` before falling back to gameplay.
