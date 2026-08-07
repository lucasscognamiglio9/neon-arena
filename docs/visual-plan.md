# Neon Arena — visual plan

Estado: implementado como guía viva · 2026-08-02

## Firma

Neon Arena es una arena PvPvE griega futurista vista desde arriba: geometría
pixel-art nítida, energía de dioses en cyan/verde/amarillo y peligro en rosa. La
regla de lectura es **forma primero, color después**: un jugador apunta con una
mano y arma reconocible; un creep tiene una silueta única; un proyectil tiene una
punta, núcleo y estela. No usamos sprites externos ni un cuadrado como entidad.

## Tokens

| Token | Valor | Uso |
| --- | --- | --- |
| `--ink` | `#e8f8ff` | texto principal y highlights mínimos |
| `--bg` | `#05060a` | fondo, contraste de siluetas |
| `--green` | `#39ff14` | jugador local, vida, CTA |
| `--cyan` | `#18e0ff` | rivales, mapa, información |
| `--yellow` | `#fff200` | aim, loot, kills |
| `--pink` | `#ff2d6b` | horda, daño, borde de peligro |
| `--purple` | `#b066ff` | bot, poderes y rareza alta |

El glow se reserva para bordes, halos y proyectiles. La superficie de UI usa
`rgba(10,16,30,.78)`, `backdrop-filter: blur(18px)`, bordes de 1–2 px y cortes
brutalistas en las esquinas; el color de relleno nunca compite con el mundo.

## Tipografía y layout

- `ui-monospace`/monospace para HUD, nombres, números y controles; sans del
  sistema solo donde mejora la lectura de una frase larga.
- Arena: cámara con zoom responsivo; fondo radial por zonas, grilla tenue,
  anillos de transición y props con seed estable. El centro queda despejado.
- HUD: HP/XP y arma abajo-izquierda; fase, vivos y kills arriba-derecha; minimapa
  arriba-derecha secundario. Leyenda colapsable arriba-izquierda.
- Mobile: twin-stick fijo en esquinas inferiores, overlay de level-up arriba;
  paneles con targets táctiles de 44 px y scroll interno, nunca debajo de los
  pulgares.
- Onboarding: panel liquid-glass centrado, dos pasos (controles → brief de
  objetivo/horda/arsenal/poderes) y una sola acción final `INICIAR PARTIDA`.

## Inventario de sprites y animaciones

| Familia | Silueta procedural | Animación/feedback |
| --- | --- | --- |
| Player / rival / filler bot | casco-gota con visor, hombros, brazo y arma hacia aim | respiración, squash/stretch, micro-recoil, barra HP |
| Grunt | hocico con mandíbula y dientes | waddle y patas ondulantes |
| Rusher | dardo con ojo | stretch, jitter y estela trasera |
| Tank | hexágono blindado/remaches | giro lento, aura pulsante |
| Elite | estrella de ocho púas/núcleo | corona giratoria, aura intensa, floor-break al morir |
| Ally | dron amistoso con visor y satélites | bobbing y órbita elíptica |
| Loot | cristal facetado + glifo del arma | spin, ring de rareza y pulse |
| Proyectil pistol | dash corto con núcleo caliente | pulso cyan/amarillo y anillo de impacto |
| Proyectil shotgun | abanico de perdigones | muzzle amplio y scatter radial |
| Proyectil rifle | lanza fina/tracer | punta larga, pierce line y impacto estrella |
| Proyectil smg | puntos encadenados | ráfaga alterna y sparks pequeños |
| Proyectil flamethrower | blobs de llama en cono | piloto azul, fuego persistente y brasas |
| Proyectil rocket | cuerpo de warhead + humo | backblast, estela curva y explosión amplia |
| Armas | pistol/shotgun/rifle/smg/flamethrower/rocket ancladas a mano | pivots, recoil y muzzle específicos |
| Pickups | cruz de Asclepio / aspis hoplita | pulso plus verde / sheen hexagonal azul |
| Cover griego | columnas, ruinas, muros, estatuas, altares y barricadas | huellas rectangulares compartidas con `MAP_OBSTACLES` |
| Zona de peligro | borde magenta + chevrons y exterior rayado | pulso de advertencia y tintado de daño |
| Poderes | tarjetas estructuradas de upgrade | selección 1/3, pulse de level-up, texto flotante |

Cada vista crea sus `Graphics` una sola vez. Las capas dinámicas se redibujan
in-place; la autoridad de posiciones, daño y upgrades sigue en el servidor.

## Criterios de QA visual

1. A 0.66× de zoom se distinguen player, creep y loot por silueta, no por texto.
2. Cualquier disparo de pistol/shotgun/rifle/smg/flamethrower/rocket se reconoce
   por la forma del arma, proyectil y muzzle en menos de 200 ms.
3. Ningún overlay bloquea los sticks; todos los botones tienen focus visible.
4. `prefers-reduced-motion` elimina transiciones innecesarias de onboarding.

## Aim y feedback de combate

- Mouse y touch comparten `normalizeAim`/`aimEndpoint`: la dirección siempre es
  un vector unitario y la guía visual no depende de la cadencia del servidor.
- `AimReticle` mantiene una sola capa `Graphics`: línea tenue + brackets para
  armas ranged; abanico segmentado + marca de alcance para melee. Al disparar
  pulsa alpha/escala y el muzzle local está limitado a 60 ms.
- Los números de daño y `sfxHit` nacen de deltas de HP autoritativos, con una
  ventana de 90 ms por entidad para que contacto continuo no sea spam. Un
  proyectil que simplemente expira ya no finge un impacto.
- El HUD usa placas glass persistentes (HP/XP/arma abajo-izquierda; fase/vivos/
  kills arriba-derecha), de modo que la telemetría sigue legible sobre las zonas.
