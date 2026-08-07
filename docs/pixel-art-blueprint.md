# Pixel-art blueprint — weapons, pickups, props, hazards

Extends `visual-plan.md` and `sprite-inventory.md`. This is the K3 art-direction
blueprint; the executable contracts are `weaponVisuals.ts`, `pickupVisuals.ts`,
`propVisuals.ts`, and `hazardVisuals.ts` (the latter win if a pixel-size detail
below is intentionally simplified for Phaser performance). All sprites are procedural
pixel geometry (no external assets), authored on a 1 px = 1 game unit grid and
scaled by the entity container. Shape first, color second. Palette tokens come
from `visual-plan.md`: `--green` life, `--cyan` info/map, `--yellow` loot/aim,
`--pink` danger/damage, `--purple` rarity/power.

Conventions used below:

- `L×W` = length × width in px, drawn horizontally pointing +X (aim direction),
  origin at the grip point.
- Hand attachment = local offset from the actor's dominant-hand joint
  (`rigRoot → arm → hand`), so the weapon is a child of the hand chain as in
  `sprite-inventory.md`.
- Every weapon reads at 0.66× zoom by silhouette alone; internal detail is
  1 px accents only.

## 1. Weapon sprites

| ID | Silhouette (L×W px) | Proportions / signature | Hand attachment | Muzzle flash | Projectile / trail | Impact |
| --- | --- | --- | --- | --- | --- | --- |
| `pistol` | 7×3 | Short rectangular slide, 2 px grip angled down-right, 1 px sight nub on top. The smallest gun; reads as a stub. | (0,0) at grip top; barrel clears the hand by 5 px so the flash never covers the fist. | 3-frame 5 px star (4 rays), yellow core / white rim, 60 ms. | Single 3×2 px bolt, yellow core, 2 px fading tail; 1 live round visible per shot. | 4 px 4-ray spark, one-frame, pink-on-target ring 6 px fading out. |
| `shotgun` | 11×4 | Thick double-tube barrel (two 1 px lines inside a 4 px body), 3 px pump under the mid-barrel, flared muzzle (+1 px wider last 2 px). | (-1,0); pump hand overlaps lower 2 px. Two-handed read. | 4-frame 9 px cone fan (3 stacked rays spreading 30°), yellow-white, 80 ms — widest flash of all guns. | 5 pellets: 2×2 px squares fanning ±12°, yellow, each with a 1 px tail; they desync over 150 ms. | Per-pellet 3 px sparks plus one shared 8 px dust cross; pink ring 10 px. |
| `rifle` | 14×3 | Long thin barrel (60% of length), 4 px stock stepped down at rear, 2 px top rail, tiny 1 px bipod notch. Longest silhouette — identifiable by length alone. | (0,0); off-hand at x=7 under the barrel. | 3-frame 7 px narrow spear flash (elongated 2:1), cyan-white tip / yellow base, 50 ms — the only cyan-tipped flash. | Single 4×1 px tracer, cyan core with 6 px oriented streak trail, fastest visual projectile. | 5 px puncture star (vertical bias), thin 8 px cyan afterline along the shot axis, pink ring 8 px. |
| `smg` | 8×4 | Boxy receiver, 3 px vertical magazine dropping below the body, short 2 px barrel, 1 px folding-stock stub at rear. Read: "box with a mag". | (0,-1); mag must not intersect the forearm — keep 1 px gap. | 2-frame 4 px stub star, yellow, 40 ms; visible every ~3rd shot to avoid strobe at high rate. | 2×2 px bolts, yellow, 1 px tail, slight alternating ±2 px vertical jitter per shot to read as a stream. | 3 px spark, pink ring 5 px; every 4th hit adds a 6 px cross so sustained fire reads as accumulating damage. |
| `flamethrower` | 12×5 | Fuel-tank back (4×5 px rounded rect at rear), ribbed hose (3 diagonal 1 px stripes) to a bell nozzle (+2 px flare at the tip). Widest body; the tank is the tell. | (-2,+1); tank sits behind the grip, nozzle forward; two-handed at x=8. | None — replaced by the cone emitter glow (2 px pulsing yellow rim at the nozzle, always on while firing). | Cone of 8–12 particles: 2–4 px teardrop blobs, yellow core → orange → pink edge over their 300 ms life, 3 px overlapping trail; cone half-angle 15°. | No per-hit spark; ground/target gets a 2-frame 6 px flicker (yellow→pink vertical flame tongues) for 120 ms. |
| `rocket` | 13×6 | Tube launcher: 13×4 main cylinder, 6 px tall rear exhaust bell, 2 px front sight post, shoulder-rest step under the rear third. Tallest weapon. | (-2,-1); rests on the shoulder line, not just the hand — attach with a -2 px upward bias so the tube sits above the fist. | 4-frame 10 px backblast cone BEHIND the tube (pink-white, 60 ms) plus a 5 px front puff; the backblast is the signature. | 5×3 px rocket: dark body, 1 px warhead tip, animated 3-frame 4 px exhaust flame (yellow→pink) and 8 px smoke trail of 2 fading squares. | Largest feedback: 16 px pink ring, 3-frame 12 px burst star, 4 ember pixels arcing out 200 ms, 6 px ground-scorch square fading over 400 ms. |

Cross-weapon rules:

- Muzzle flashes never exceed the `pistol` flash duration (60 ms) except
  `shotgun` (80 ms) — flashes are feedback, not persistent light.
- Trail length encodes speed class: `rifle` longest/thinnest, `smg` shortest,
  `rocket` only smoke (the body is the readable element).
- All impact rings use `--pink`; projectile cores never use pink except flame
  edges, so "pink on you" always means damage.

## 2. Health / shield pickups

Both pickups are 12×12 px icons inside the standard `loot` faceted-crystal
frame (rarity ring and pulse per `visual-plan.md`), animated as 4-frame loops
at 8 FPS to match the pickup profile.

Health icon — "vial of ichor":

- Frame shape: 5×8 px vertical vial, 2 px neck, liquid fill line rising
  frames 1→4 (3 px → 6 px), `--green` liquid, white 1 px outline, 1 px
  highlight on the left edge.
- Idle pulse: whole icon breathes 1.0→1.08 scale over the 4 frames; a 2 px
  plus-sign glyph floats above the vial on frames 2–3 only.

Shield icon — "aegis shard":

- Frame shape: 8×8 px hoplite shield (circle approximated by a stepped octagon
  outline), 3 px boss (center dot) in `--cyan`, 1 px rim.
- Animation: rim brightens clockwise over the 4 frames (a 2 px arc segment
  rotates 90° per frame); boss blinks white on frame 1.
- Distinction rule: shield never uses green and health never uses cyan; at
  0.66× zoom the vial (tall) vs shield (round) silhouettes alone must suffice.

## 3. Greek props — visual + cover footprint

Props keep the two-layer glow/core neon rendering and fixed-seed layout of
`client/src/render/props.ts`. Cover props add a rectangular footprint used for
occlusion only (server remains authoritative for collision). Footprints are
axis-aligned in world units, stated as `W×D` relative to the prop's center.

| Prop | Pixel visual | Cover footprint | Occlusion |
| --- | --- | --- | --- |
| `column-broken` | Fluted column stump: 10 px wide base step, 6 px shaft with 3 vertical 1 px flute lines, jagged 2 px broken top edge, 2 fallen 3 px drum segments beside it. | 24×24 | Blocks shots and vision; entities pass behind it with the standard depth swap. |
| `column-standing` | Full 6×28 px fluted shaft, 8 px capital (abacus + echinus steps), 8 px base; a 2 px crack runs diagonally mid-shaft. | 16×16 | Blocks shots; tall enough that the depth swap triggers 8 px earlier (sprite taller than footprint). |
| `statue-hero` | Hoplite statue: 4 px plinth, 10 px body silhouette (spear up, round shield left), weathered 1 px chip pixels at edges; single cold-cyan glow. | 28×20 | Blocks shots and vision. |
| `altar` | 14×8 px stepped plinth with a 3 px flame bowl; the flame is a 3-frame 4 px cyan-yellow flicker (the only animated prop pixel). | 32×16 | Low cover: blocks shots below torso height — creeps hidden, players' heads/helms visible. |
| `ruin-wall` | 20×6 px wall segment: 2 courses of 1 px brick lines, crumbled right end (staircase profile), moss dots avoided (palette stays cold). | 40×12 | Blocks shots and vision; the crumbled end tile (right 8 px) is non-blocking. |

Occlusion order (back to front, per frame):

1. Zone background + grid (depth −500), floor decals/scorch (−400).
2. Prop glow/core layers (−300), including cover footprints' debug outline.
3. Projectiles and ground trails (below actors so flames/trails slide under
   feet), then pickups.
4. Entities sorted by `y` (feet position), standard top-down depth.
5. A prop whose footprint contains an entity's feet re-sorts above that entity
   (entity walks "behind" the prop); its glow layer stays at −300 so the halo
   never covers actors.
6. Muzzle flashes, impacts, damage numbers, danger-zone ring overlay, HUD.

## 4. Danger zone — ring, exterior, damage feedback

The closing ring (battle-royale boundary) stays dynamic, drawn each frame from
`state.zoneRadius` as today; this spec fixes its look.

Safe-ring boundary:

- Core: 2 px solid `--pink` circle at the authoritative radius, plus a 1 px
  white inner hairline at −2 px for crispness.
- Animated dashes: 12 px pink dashes rotate along the ring at 24 px/s inward
  direction (counter-rotating 6 px white dashes at half speed) so "closing" is
  readable even when the ring is off-screen stationary.
- Pulse: ring alpha breathes 0.7→1.0 at 1 Hz; during the last 5 s of a shrink
  phase the pulse rate doubles and the ring gains a 6 px outer glow pass.

Exterior (the danger field outside the ring):

- Fill: pink at 8% alpha over everything outside the radius, with a 20 px
  gradient band inside the edge fading to 0 — the boundary reads as a wall,
  not a line.
- Texture: 4 px scanlines (1 px pink, 20% alpha, 32 px spacing) scrolling
  outward at 16 px/s; a per-frame 1 px noise flicker on the scanlines sells
  "hostile energy". All of it is one redrawn `Graphics` layer, no per-frame
  allocations.
- Minimap: ring and exterior mirrored as a simple pink circle + shaded exterior.

Damage feedback (standing in the exterior):

- On the local player: 2 px pink vignette border pulsing at the damage tick
  rate, HP bar flashes white→pink for 120 ms per tick, and a 4 px pink
  upward-drifting ember pixel spawns at the player every tick (max 6 live).
- On any visible entity in the zone: 1-frame pink outline flash per tick plus
  the standard authoritative damage number (90 ms window per `visual-plan.md`).
- Rule: the zone never spawns fake impact sparks; all damage numbers and
  flashes come from authoritative HP deltas only.

## 5. Atlas entries

Pinned-frame IDs for the Visual Atlas (`setAnimationTime` / deterministic
frames), one row per sheet cell:

```
weapon/pistol, weapon/shotgun, weapon/rifle, weapon/smg,
weapon/flamethrower, weapon/rocket            # idle + attack(muzzle) frames
muzzle/pistol, muzzle/shotgun, muzzle/rifle, muzzle/smg,
muzzle/rocket-backblast                       # 3–4 frame strips
proj/pistol, proj/shotgun-pellet, proj/rifle-tracer, proj/smg,
proj/flame-particle, proj/rocket              # + trail variants
impact/spark, impact/pellet-cross, impact/puncture,
impact/flame-flicker, impact/rocket-burst     # frame strips
pickup/health-vial, pickup/shield-aegis       # 4-frame loops
prop/column-broken, prop/column-standing, prop/statue-hero,
prop/altar, prop/ruin-wall                    # static + altar flame
zone/ring, zone/exterior-scanlines, zone/damage-ember
```

## 6. Acceptance checks

1. At 0.66× zoom, all six weapons are distinguishable by silhouette alone in a
   side-by-side atlas row; no two share the same L×W bounding box.
2. Every muzzle flash ends within 80 ms and never occludes the weapon sprite
   itself (flash origin is at least 1 px past the muzzle).
3. `rifle` vs `pistol` projectiles are identifiable within 200 ms of flight by
   trail length/color; `rocket` is identifiable by its smoke trail and body.
4. Health and shield pickups are distinguishable by silhouette (tall vial vs
   round shield) with colors disabled (grayscale check).
5. Each cover prop's footprint rectangle matches its visual base within ±2 px;
   walking behind `column-standing` and `statue-hero` triggers the depth swap;
   `altar` hides creeps but not player helmets.
6. Danger-ring rotation direction reads as "closing" (dashes move inward);
   exterior scanlines never render inside the safe radius; the ring's
   authoritative radius matches `state.zoneRadius` exactly each frame.
7. Zone damage feedback (vignette pulse, HP flash, embers) fires only on
   authoritative HP ticks — a stationary expired projectile or the exterior
   visual alone produces zero damage numbers.
8. All new layers create their `Graphics` once; a 60 s soak with
   `pistol`/`smg` auto-fire and the ring closing shows no growth in game-object
   count (per the renderer's no-allocation contract).
