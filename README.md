# vegetation-kit

Plants that find their own way. Climbers grow over any triangle mesh, moss and snow settle on it, and mixed communities plant themselves by slope, light and water. Everything wears one of four styles and one of four seasons, and moves in one wind.

**[Open the showcase](https://moritzbrantner.github.io/vegetation-kit/)** · [Download the kit](https://github.com/moritzbrantner/vegetation-kit/releases)

![A stone arch covered in ivy, wisteria and hanging vines](docs/ruin.jpg)

## What it can do

**Grow along other meshes.** Give it any mesh: a wall, a statue, a house, a dead tree, a heap of barrels. Tips start at the roots and search the surface step by step. They follow light and height, keep away from each other, go round corners, bridge small gaps and hang where the surface ends. Stems thicken with all they feed. Leaves face outwards.

- Five species behave differently: ivy, Virginia creeper, wisteria, hanging vine and strangler roots.
- Age runs from 0 to 1. A plant at age 0.5 is exactly the start of the same plant at age 0.8.
- No attached stem is farther than 17 mm from its host, and no stem passes through it. The tests check both on four very different hosts.

**Settle.** Moss looks for damp, shaded and level places. Snow looks for open sky. Fallen leaves lie on ledges and ground. Each is a thin mesh of its own with a ragged rim.

**Change style and season.** A style changes shapes, textures and colours together, on shipped trees, scanned herbs, grown climbers and their hosts alike.

| Style | What is different |
| --- | --- |
| Natural | Scanned leaves and bark with relief. Light shines through leaves. |
| Storybook | No cut-out cards at all. Leaves become solid folded shapes and faceted clumps in three tones. |
| Painterly | Broad gouache strokes and larger leaves. Orange and lemon where the sun falls, blue and violet in the shade. Crowns are lit as one round mass. |
| Ink | Black leaves for shade, bare paper for light, pen lines and hatching, and a drawn contour. Only a thin wash tells the season. |

Spring brings young leaves and blossom, autumn turns and thins the leaves, winter bares the trees and lays snow. Evergreens stay green.

**Move in one wind.** The motion is the foliage wind of [render-engine](https://github.com/moritzbrantner/render-engine), so a game shows the same movement as the page. Roots and attached stems do not move.

**Carry leaves of true size.** Trees and bushes are made of twigs. Each card shows one twig with about forty photographed leaves and is cut so that a beech leaf measures 7.5 cm and a hawthorn leaf 4 cm. Bushes grow stem by stem from the ground. Far trees use pictures of whole boughs, on which the leaves are just as large. The table is in [`src/sprays.ts`](src/sprays.ts) and tests hold every species to it.

**Plant a place.** Every species has a range of slope, light and moisture and its own distance to others. Trees settle first and shade the rest. The result is a list of numbers that a game can read. Grass is laid as a carpet of squares that follow the ground.

## Use the files in a game

Pin `https://github.com/moritzbrantner/vegetation-kit/releases/download/kit-v<N>/vegetation-kit.tar` with the hash beside it. Units are metres and +Y is up. `kit.json` lists every piece with its levels, distances, bounds, collision, licence and data. Files share textures by relative path, so keep the folders as they are.

| Pieces | What they are |
| --- | --- |
| `climber.<name>` | A climber together with its host, for example `climber.ivy-arch`. |
| `climber.<species>-<shape>` | A climber alone, for a wall, a corner, a column or a beam. `data.fits` says where to put it. |
| `climber.house-<species>` | A climber alone that fits a released building in place. |
| `tree.<name>`, `bush.<name>-<n>` | Trees in three levels and bushes in two, with leaves of true size. A style and a season follow the name where there are any, for example `tree.oak.painterly-summer`. |
| `styled.<plant>.<style>-<season>` | Small plants in a style and a season. |
| `cover.sward-<n>.<style>-<season>` | Grass by the metre, in three levels. Lay the squares 0.9 m apart and turn them at random. |
| `scan.<plant>-<n>` | Single scanned herbs, ferns, flowers and grass. |
| `plan.stream-valley` | Ground with a planting plan in its data. |
| `finish.<style>.<group>` | Texture sets, one material on each board. |

What the data of a piece means:

- **`_WIND`** is a vertex attribute of four normalized bytes: branch weight, leaf flutter, phase, and one that is not used. `data.wind.foliageWind` holds the amplitudes for render-engine's `FoliageWind`. `data.wind.bounds.margin` is the farthest a vertex moves, so grow culling bounds by it.
- **`data.attachment`** names the host, the roots, a spread of holds with their normals, the length of the stems and the farthest free end. A game can use it to cut a plant, to let it fall or to keep it off a door.
- **`data.growth`** lists how many indices of each mesh to draw for each tenth of the age. Triangles are in order of birth, so a plant can grow in a game without new files. Stems keep the thickness of the full age then.
- **`data.plan`** has one row per plant: position, up vector, turn and scale.

Leaves use `alphaMode: MASK`. Light through leaves is a shader effect of the page. A game adds its own, for example with the back light of its foliage shader.

## Call the systems

```sh
bun add git+https://github.com/moritzbrantner/vegetation-kit.git#<commit>
```

```ts
import { climberMesh, coat, findRoots, grow, Host } from "@moritzbrantner/vegetation-kit";

const host = new Host([arch, wall], { sun });            // any three.js objects, placed first
const roots = findRoots(host, "foot", 2, seed);          // or your own points
const ivy = grow(host, { species: "ivy", seed, roots, floor: 0 });
scene.add(climberMesh(ivy, { age: 0.6, season: "autumn", level: 0 }));
scene.add(coat(host, "moss", { amount: 0.5 }));
```

- `loadFinishes(styles, groups, load)` reads the texture sets. `dress(object, { style, season, finishes })` dresses any shipped plant or stone. `dressClimber` does the same for a grown one.
- `new Breeze(wind).attach(object, treeWind(height))` moves it. Call `breeze.sample(time)` each frame.
- `sward({ seed, season, style })` makes a square of grass and `carpet(host, squares, { seed, area, spacing })` lays it over the ground.
- `bush("hazel", { seed, level })` grows a bush. `tree(shipped, "oak", level)` puts a crown of true-sized leaves on a shipped tree.
- `boughs(tree)` makes light wood for the distance that keeps every branch whole.
- `plant(host, { members, area, seed })` returns a plan and `instances(plan, prototype)` shows it.

Nothing here needs a browser. The kit itself is baked with the same calls in [`kit.config.ts`](kit.config.ts).

## Add something

- **A species.** Add a row to [`src/species.ts`](src/species.ts). The numbers weigh the choices of a tip: keep going, climb, seek light, wander, avoid neighbours, follow ledges. The scene "Growth over anything" lists it by itself.
- **A style.** Add its name in [`src/style.ts`](src/style.ts), what it does to a colour in `grade`, and what it does to shapes in `foliage` and `solid`. If it needs textures, add a filter in [`scripts/looks.ts`](scripts/looks.ts).
- **A tree or bush.** Add its leaf to [`src/sprays.ts`](src/sprays.ts), its twig to `sprayAtlas` in [`scripts/prepare.ts`](scripts/prepare.ts), and a row to [`src/trees.ts`](src/trees.ts) or to `BUSHES` in [`src/crown.ts`](src/crown.ts).
- **A plant for communities.** Add a row to [`src/community.ts`](src/community.ts).
- **A piece.** Yield it in [`kit.config.ts`](kit.config.ts).

```sh
bun install
bun run check          # types and tests
bunx asset-kit build   # dist/kit
bunx asset-kit site    # dist/site
bunx asset-kit serve
```

The texture sets are made by `bun scripts/prepare.ts` from downloads that are pinned by hash. You only need it to change them. It needs the `ktx` command.

## Limits

- Growing a large plant takes between a tenth of a second and a few seconds, so do it while loading or use the baked files.
- Climbers do not move with a host that moves or bends. Grow on a still host.
- A host must be made of faces with an area. Leaves of a tree are left out on purpose. Thin things such as chains and railings are hard to hold on to.
- A climber knows the host and itself. Two climbers on one host do not avoid each other.
- Moss and snow are shells over the surface. They do not fall off and they do not fill gaps between stones.
- The season of a scanned herb is a change of colour and number. It does not grow new shapes.
- Trees have the wooden frames of asset-tooling. Their crowns are flat cards, so they look best from about three metres.
- There are no conifers yet. Their needles need the same rebuilding as the leaves of the broadleaf trees.
- The release is about 200 MB of plain glTF with KTX2 textures. The page loads a packed copy. Climbers take a good third of the kit and have up to 120,000 triangles each.
- Planting looks at the ground below each plant. It does not simulate years of competition.

## Licences

The code is MIT. Every piece in `kit.json` names its licence and its credit.

- The wood of the trees, meadow, marsh, forest floor, deadwood, stones and the house: Moritz Brantner, [asset-tooling](https://github.com/moritzbrantner/asset-tooling), with bark, grass and flowers by Quaternius and scans by Poly Haven, all CC0.
- Leaves, bark, moss, snow and ground: [ambientCG](https://ambientcg.com), CC0.
- Ferns, nettles, flowers, grass and the tree stump under `scan.`: [Poly Haven](https://polyhaven.com), CC0.

Some bundles in asset-tooling are replaced in place. This repository keeps the exact archives it was built from in the release [`sources-v1`](https://github.com/moritzbrantner/vegetation-kit/releases/tag/sources-v1). The texture sets made here are in [`sources-v2`](https://github.com/moritzbrantner/vegetation-kit/releases/tag/sources-v2).
