# Procedural pixel-sprite inventory

The renderer in `client/src/render/pixelSpriteView.ts` is an optional adapter
for the Phaser scene. It is intentionally independent from `ArenaScene`: the
scene owns network state and calls the view's small mutation API once per frame.
No external image assets, emoji, or flat colored entity squares are required.

## Integration contract

```ts
const view = new PixelSpriteView(scene, {
  kind: "player",
  color: 0x39ff14,
  radius: 15,
  weaponId: player.weaponId,
});

view.setPosition(player.x, player.y);
view.setFacing(player.aimX, player.aimY);
view.setAnimation(player.alive ? (moving ? "walk" : "idle") : "death");
view.setState({ dead: !player.alive });
```

`setPosition`, `setFacing`, `setAnimation`, and `setState` mutate persistent
`Container`/`Graphics` objects. The animation path only clears and redraws the
existing dynamic layer; it does not create game objects or arrays. Call
`destroy()` when the corresponding entity leaves the authoritative map.

The Visual Atlas can pin a deterministic frame with
`setAnimationTime(milliseconds)` (alias `setTimelinePosition`) and release it
with `clearAnimationTime()`. The Phaser-free profile table provides distinct
8–14 FPS cadences, durations, and emphasis by kind. Each clip is acted in
perceptual phases rather than a two-pose toggle: idle/move use four phases,
attack five (anticipation/contact/follow-through/recovery), hit three
(recoil/shudder/settle), and death five (stagger/collapse/impact/fade/hold).
`bodyGfx`, the arm/weapon container, and `fxGfx` receive the same phase so the
silhouette and feedback read as one performance.

Actors (`player`, `ally`, and all creep kinds) use a persistent articulated
tree: `rigRoot → pelvis/torso → head`, with upper/lower arm and hand chains,
upper/lower leg and foot chains, and the weapon as a child of the dominant
hand. `SpriteRigPose` is the Phaser-free pose contract. Walk keeps the head
counter-rotated and feet planted while legs alternate; attack drives a small
hip/torso twist through shoulder → elbow → hand → weapon. Pickup/exhibitor
kinds keep their bitmap silhouette and hide actor-only limb chains.

## Visual roster

| Kind | Mythic pixel motif | Shared IDs |
| --- | --- | --- |
| `player` | Hoplite helmet, laurel crest, aegis and aim-facing arm | `Player.weaponId` |
| `grunt` | Minotaur mask, horns and bronze jaw | `CREEP_TYPES.grunt` |
| `rusher` | Hermes dart, wing fins and eye | `CREEP_TYPES.rusher` |
| `tank` | Aegis shield, column plates and rivets | `CREEP_TYPES.tank` |
| `elite` | Medusa crown, eight rays and hostile core | `CREEP_TYPES.elite` |
| `boss` | Hydra/kraken crown with three orbiting heads | future boss kind |
| `ally` | Oracle automaton and laurel halo | `Ally` |
| `loot` | Faceted relic crystal and weapon glyph | `Loot.weaponId` |
| `power` | Olympian rune shard and rotating sigil | `UPGRADES[].id` |
| `weapon` | Equipable glyph/armament family | `WEAPONS[].id` |

The shared arsenal has six visual families, defined once in
`client/src/render/weaponVisuals.ts`: `pistol` (compact L), `shotgun` (twin
barrel), `rifle` (long lance), `smg` (stubby box/magazine), `flamethrower`
(tanks/nozzle), and `rocket` (shoulder tube/warhead). Each family carries its
hand pivot, muzzle, projectile/trail and impact silhouette, so changing a
weapon cannot leave the Atlas preview on a generic diamond.

Survival pickups are intentionally shape-first: `pickup-health` is an
Asclepius votive with a cross and green plus pulse; `pickup-shield` is a blue
aspis hexagon with a sheen sweep. `PickupView` is timeline-scrubbable and
shares the same persistent-Graphics discipline as actor views.

Map cover is derived from the authoritative `MAP_OBSTACLES` rectangles through
the Phaser-free `PROP_COVER_FOOTPRINTS` contract. Ruins, walls, and pillars
therefore retain their collision footprint; Atlas also offers statue, altar,
and barricade showcases. `ZoneBackground.setHazard(radius, timeMs)` adds a
magenta/orange chevron border and diagonal-patterned exterior tint without
owning the authoritative zone state.

All entity kinds support eight-way facing and `idle`, `walk`, `attack`, `hit`,
and `death` state changes. Pickup-only kinds (`loot`, `power`) use their idle,
hit and death pulses and can still be oriented for a consistent API.

The Phaser-free `client/src/render/spriteInventory.ts` table is the testable
contract. `server/test/spriteInventory.test.ts` checks that it stays aligned
with the current shared weapon, creep, rarity, and upgrade IDs.
