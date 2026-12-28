import { type BuildContext, defineKit, type MadePiece, measure, type Piece, reduce } from "@moritzbrantner/asset-kit-core";
import * as THREE from "three";
import { sources } from "./kit.sources.ts";
import { bush, BUSHES, type Climber, type ClimberMeshOptions, climberWind, coat, dress, dressClimber, findRoots, type Finishes, grassWind, ground, grow, Host, HOUSE, loadFinishes, plant, planData, community, type Season, SEASONS, SPECIES, type SpeciesName, SPRAYS, type Style, STYLES, sward, tree, TREES, treeWind, valley, windData, windWeights } from "./src/index.ts";

const groups = ["climbers", "sprays", "trees", "ground", "stone", "scans"], styles = Object.keys(STYLES) as Style[];
/** The source a piece comes from, by its key. */
const sourceOf = (key: string) => (key.startsWith("greyhaven.marshal-house") ? "marshal-house" : key.split(".")[0]);
const capital = (text: string) => text.replace(/^./, (c) => c.toUpperCase());
const round = (v: THREE.Vector3) => v.toArray().map((n) => Math.round(n * 1000) / 1000);

/** What a climber holds on to, so a game can cut it, drop it or keep it off a door. */
function attachment(climber: Climber, host?: string) {
  const { nodes, species } = climber, held = nodes.filter((n) => n.attached), length = nodes.reduce((n, node) => n + (node.parent >= 0 ? node.point.distanceTo(nodes[node.parent].point) : 0), 0), step = Math.max(1, Math.floor(held.length / 24));
  return {
    schema: "vegetation-attachment-v1", ...(host ? { host } : {}), species: climber.name, seed: climber.seed, age: climber.age,
    roots: climber.roots.map(round), /** A few holds spread over the plant. */ holds: held.filter((_, i) => i % step === 0).map((n) => ({ point: round(n.point), normal: round(n.normal) })),
    stemMetres: Math.round(length * 10) / 10, share: Math.round((held.length / nodes.length) * 100) / 100, farthestFree: Math.round(Math.max(...nodes.map((n) => n.free)) * 100) / 100, evergreen: !species.autumn,
  };
}
/** Triangles for a physics engine. */
function coarse({ attributes: { position }, index }: THREE.BufferGeometry) {
  return { vertices: Array.from({ length: position.count }, (_, i) => [position.getX(i), position.getY(i), position.getZ(i)].map((v) => Math.round(v * 1000) / 1000)), triangles: Array.from({ length: index!.count / 3 }, (_, i) => [0, 1, 2].map((k) => index!.getX(i * 3 + k))) };
}
/** The nearest direction on a grid of 1/64 that is still of length one, as glTF asks. */
const directions = new Map<number, [number, number, number]>();
function direction(x: number, y: number, z: number): [number, number, number] {
  const n = 64, l = Math.hypot(x, y, z) || 1, v = [x / l, y / l, z / l], at = v.map((c) => Math.round(c * n)), id = ((at[0] + n) * 129 + at[1] + n) * 129 + at[2] + n;
  let best = directions.get(id);
  if (!best) {
    let least = Infinity;
    for (let a = -2; a <= 2; a++) for (let b = -2; b <= 2; b++) for (let c = -2; c <= 2; c++) {
      const p: [number, number, number] = [(at[0] + a) / n, (at[1] + b) / n, (at[2] + c) / n], off = Math.abs(Math.hypot(...p) - 1), far = a * a + b * b + c * c;
      if (off < 0.005 && far + off < least) { least = far + off; best = p; }
    }
    directions.set(id, best ??= [Math.sign(at[0]), 0, 0]);
  }
  return best;
}
/** Round a shape to what an eye can tell apart: half a millimetre, a degree, half a texel, one step of a screen colour. Light levels take coarser steps. It packs to about half. */
function rounded<T extends THREE.Object3D>(object: T, level = 0): T {
  object.traverse((o) => {
    const geometry = (o as THREE.Mesh).geometry as THREE.BufferGeometry | undefined;
    for (const [name, steps] of [["position", [1024, 512, 256][level]], ["uv", [1024, 1024, 512][level]]] as const) {
      const a = geometry?.getAttribute(name);
      if (a?.array instanceof Float32Array && !(a as THREE.InterleavedBufferAttribute).isInterleavedBufferAttribute) a.array.forEach((v, i) => { a.array[i] = Math.round(v * steps) / steps; });
    }
    const normal = geometry?.getAttribute("normal");
    if (normal?.array instanceof Float32Array && !(normal as THREE.InterleavedBufferAttribute).isInterleavedBufferAttribute) for (let i = 0; i < normal.count; i++) normal.setXYZ(i, ...direction(normal.getX(i), normal.getY(i), normal.getZ(i)));
    const colour = geometry?.getAttribute("color");
    if (geometry && colour?.array instanceof Float32Array) {
      const bytes = new Uint8Array(colour.count * 4).fill(255), clamp = (v: number) => Math.round(Math.min(1, Math.max(0, v)) * 255);
      for (let i = 0; i < colour.count; i++) { bytes[i * 4] = clamp(colour.getX(i)); bytes[i * 4 + 1] = clamp(colour.getY(i)); bytes[i * 4 + 2] = clamp(colour.getZ(i)); }
      geometry.setAttribute("color", new THREE.BufferAttribute(bytes, 4, true));
    }
  });
  return object;
}
type Dressed = Omit<ClimberMeshOptions, "level" | "leaves"> & { style: Style; season: Season };
/** Three levels of one climber, with its wind and its attachment. */
function levels(climber: Climber, finishes: Finishes, options: Dressed, host?: { key: string; object(level: number): THREE.Object3D }) {
  const make = (level: 0 | 1 | 2) => {
    const group = new THREE.Group(), plant = dressClimber(climber, { ...options, finishes, level });
    group.name = climber.name;
    // Every engine finds the tangents of a leaf by itself, and they would be a quarter of the file.
    plant.traverse((o) => { (o as THREE.Mesh).geometry?.deleteAttribute("tangent"); });
    group.add(rounded(plant, level));
    if (host) { const stone = host.object(level); stone.name = "host"; group.add(stone); }
    return { group, growth: plant.userData.growth as unknown };
  };
  const [near, middle, far] = [make(0), make(1), make(2)], wind = climberWind(measure(near.group).bounds.max[1]);
  return {
    model: near.group, levels: [{ model: middle.group, distance: 9 }, { model: far.group, distance: 26 }],
    data: { wind: windData(wind), attachment: attachment(climber, host?.key), style: options.style, season: options.season, /** Indices to draw for each tenth of the age, per mesh. */ growth: near.growth },
  };
}

async function* pieces(context: BuildContext): AsyncGenerator<MadePiece> {
  const keys = context.keys("scans"), finishes = await loadFinishes(styles, groups, async (key) => (keys.includes(key) ? { scene: (await context.load("scans", key)).scene, data: (context.describe("scans", key) as { data?: Record<string, unknown> }).data } : undefined));
  const credit = "Moritz Brantner, with leaf and bark scans by ambientCG (CC0)", license = "MIT AND CC0-1.0";
  /** Stones of a host at three levels of detail, each in its own place. */
  async function host(parts: { key: string; at?: [number, number, number]; turn?: number }[]) {
    const near = new THREE.Group();
    for (const { key, at = [0, 0, 0], turn = 0 } of parts) { const { scene } = await context.load(sourceOf(key), key, "lod0"); scene.position.fromArray(at); scene.rotation.y = turn; near.add(scene); }
    near.updateMatrixWorld(true);
    return { near, levels: [near, await reduce(near, 0.42, 0.01), await reduce(near, 0.16, 0.022)], solid: new Host(near) };
  }
  const at = (x: number, y = 0, z = 0) => new THREE.Vector3(x, y, z), key = (id: string) => `climber.${id}`;

  // ---- Texture sets and scanned herbs ----
  // They are passed on as pieces of this kit, so that everything here shares one copy of each texture.
  for (const id of keys) {
    const { title, family, tags, data, origin, files, collision } = context.describe("scans", id) as unknown as Piece, [near, ...far] = files, load = async (level: string) => (await context.load("scans", id, level)).scene;
    yield { separate: true, key: id, title, family, tags, data, collision, license: origin.license, credit: origin.credit, model: await load(near.level), levels: await Promise.all(far.map(async (f) => ({ model: await load(f.level), distance: f.distance ?? 10 }))) };
  }

  // ---- Shipped pieces that hold up from near by ----
  // The coarse files of the bundles lose their texture, their stalks or their shape, so every level here is made anew from the finest.
  for (const source of sources) for (const id of source.keep ?? []) {
    const { scene } = await context.load(source.name, id, "lod0"), entry = context.describe(source.name, id) as Record<string, any> | undefined, { family } = source, whole = measure(scene).triangles, steps: [number, number, number][] = whole > 1200 ? [[0.4, 0.012, 12], [0.14, 0.03, 32]] : whole > 260 ? [[0.42, 0.015, 14]] : [];
    if (/Meadow|Marsh|Forest|Ferns/.test(String(family))) windWeights(scene, { height: measure(scene).bounds.max[1], stiffness: 1.6 });
    const levels: { model: THREE.Object3D; distance: number }[] = [];
    for (const [share, error, distance] of steps) levels.push({ model: await reduce(scene, share, error), distance });
    yield { separate: true, key: id, title: typeof entry?.title === "string" ? entry.title : capital(id.split(".").at(-1)!.replace(/-/g, " ")), family: typeof family === "string" ? family : Object.entries(family ?? {}).find(([prefix]) => prefix && id.includes(prefix))?.[1] ?? family?.[""] ?? capital(source.name), license: source.license, credit: source.credit, model: scene, levels, collision: /Hosts|wood|stones|trees/i.test(JSON.stringify(family)) ? { boxes: [{ ...measure(scene).bounds, id: "whole" }] } : "none" };
  }

  // ---- Climbers with their hosts ----
  type Plan = { id: string; title: string; species: SpeciesName; parts: { key: string; at?: [number, number, number]; turn?: number }[]; roots: number; near?: THREE.Vector3; radius?: number; seed: number; vigour?: number; moss?: number; looks?: [Style, Season][] };
  const first: [Style, Season] = ["natural", "summer"];
  const plans: Plan[] = [
    { id: "ivy-arch", title: "Ivy on a stone arch", species: "ivy", parts: [{ key: "shrine.kit.arch" }], roots: 2, near: at(-1.7, 0, 0.36), radius: 0.9, seed: 3, vigour: 0.95, moss: 0.45, looks: [["storybook", "summer"]] },
    { id: "wisteria-arch", title: "Wisteria on a stone arch", species: "wisteria", parts: [{ key: "shrine.kit.arch" }], roots: 2, near: at(1.7, 0, 0.36), radius: 0.8, seed: 5, vigour: 1.15, looks: [["natural", "spring"]] },
    { id: "creeper-ruin", title: "Virginia creeper on a broken wall", species: "creeper", parts: [{ key: "shrine.kit.wall" }], roots: 3, near: at(0, 0, 0.3), radius: 2.4, seed: 2, vigour: 0.9, looks: [["natural", "autumn"]] },
    { id: "ivy-statue", title: "Ivy on a guardian", species: "ivy", parts: [{ key: "monuments.kit.statue" }], roots: 2, seed: 6, vigour: 0.7, moss: 0.4, looks: [["ink", "summer"]] },
    { id: "fig-pillar", title: "Strangler roots on a pillar", species: "fig", parts: [{ key: "shrine.kit.pillar" }], roots: 2, seed: 4, vigour: 0.85 },
    { id: "curtain-arch", title: "Hanging vines under an arch", species: "curtain", parts: [{ key: "shrine.kit.arch" }], roots: 4, seed: 7, vigour: 0.85 },
    { id: "ivy-dead-oak", title: "Ivy on a dead oak", species: "ivy", parts: [{ key: "greyhaven-trees.kit.dead-oak-2" }], roots: 3, near: at(0, 0, 0), radius: 1.2, seed: 8, vigour: 0.8 },
  ];
  for (const { id, title, species, parts, roots, near, radius, seed, vigour, moss, looks = [] } of plans) {
    const stone = await host(parts), climber = grow(stone.solid, { species, seed, roots: findRoots(stone.solid, SPECIES[species].climb >= 0 ? "foot" : "crown", roots, seed, { near, radius, floor: 0.02 }), vigour, floor: 0.02 }), shell = moss ? coat(stone.solid, "moss", { amount: moss, floor: 0, seed, detail: 0.14 }) : undefined, green = new THREE.Group();
    if (shell) green.add(shell);
    const collision = { boxes: parts.map((p, i) => ({ ...measure(stone.near.children[i]).bounds, id: p.key.split(".").at(-1)! })) };
    for (const [style, season] of [first, ...looks]) {
      const tail = style === "natural" && season === "summer" ? "" : `.${style === "natural" ? season : season === "summer" ? style : `${style}-${season}`}`, note = tail ? ` (${[style === "natural" ? "" : STYLES[style].title.toLowerCase(), season === "summer" ? "" : season].filter(Boolean).join(", ")})` : "";
      const white = SEASONS[season].snow ? coat(stone.solid, "snow", { amount: 0.9, seed }) : undefined;
      yield {
        separate: true, key: `${key(id)}${tail}`, title: title + note, family: "Grown on a host", tags: [species, style, season], license, credit: `${credit}. Host: Moritz Brantner, asset-tooling`, collision,
        ...levels(climber, finishes, { style, season }, { key: parts.map((p) => p.key).join(" "), object: (level) => { const all = new THREE.Group(); all.add(dress(stone.levels[level], { style, season, finishes })); if (shell && level < 2) all.add(rounded(dress(green, { style, season, finishes }), 1)); if (white) { const snow = new THREE.Group(); snow.add(white); all.add(rounded(dress(snow, { style, season, finishes }))); } return all; } }),
      };
    }
  }

  // ---- Climbers that fit a released building, without the building ----
  const house = await host(HOUSE.stones.map(({ key: k, at: p, turn }) => ({ key: k, at: p, turn })));
  for (const { id, title, species, near, radius, roots, vigour } of HOUSE.plants) {
    const climber = grow(house.solid, { species, seed: 17, vigour, floor: 0.02, roots: findRoots(house.solid, "foot", roots, 17, { near: at(...near), radius, floor: 0.02 }) });
    for (const season of (species === "wisteria" ? ["summer", "spring"] : species === "creeper" ? ["summer", "autumn"] : ["summer"]) as Season[]) { const made = levels(climber, finishes, { style: "natural", season }); yield { key: `climber.house-${id}${season === "summer" ? "" : `.${season}`}`, title: title + (season === "summer" ? "" : ` (${season})`), family: "Grown for a building", tags: [species, "house", season], license, credit, collision: "none", separate: true, ...made, data: { ...made.data, fits: "greyhaven-marshal-house-v1, shell and roof in their own places" } }; }
  }

  // ---- Climbers alone, on shapes that a level has everywhere ----
  const box = (w: number, h: number, d: number, x = 0, y = 0, z = 0) => new THREE.Mesh(new THREE.BoxGeometry(w, h, d).translate(x, y + h / 2, z));
  const shapes: Record<string, { fits: string; object(): THREE.Object3D; roots: THREE.Vector3[]; crown?: THREE.Vector3[] }> = {
    wall: { fits: "a straight wall in the plane z = 0, 4 m wide and 3 m high, with its top edge", object: () => box(4, 3, 0.4, 0, 0, -0.2), roots: [at(-0.7, 0.04, 0.01), at(0.6, 0.04, 0.01)], crown: [at(-1.3, 3.01, -0.1), at(-0.2, 3.01, -0.1), at(1, 3.01, -0.1)] },
    corner: { fits: "an outer corner: walls in the planes z = 0 and x = 0, 3 m high", object: () => box(3, 3, 3, -1.5, 0, -1.5), roots: [at(-0.3, 0.04, 0.01), at(0.01, 0.04, -0.5)], crown: [at(-0.4, 3.01, -0.3), at(-0.3, 3.01, -1.1)] },
    column: { fits: "a round column of 0.4 m radius, 3.2 m high", object: () => new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.4, 3.2, 28, 1).translate(0, 1.6, 0)), roots: [at(0.41, 0.04, 0), at(-0.3, 0.04, 0.3)], crown: [at(0.2, 3.21, 0.1), at(-0.2, 3.21, 0), at(0, 3.21, -0.2)] },
    beam: { fits: "a beam or lintel, 3 m long, 0.3 m thick, with its underside at 2.6 m", object: () => box(3, 0.3, 0.3, 0, 2.6, 0), roots: [], crown: [at(-0.9, 2.91, 0), at(0.1, 2.91, 0), at(0.9, 2.91, 0)] },
  };
  const alone: [SpeciesName, string, number, number, [Style, Season][]?][] = [["ivy", "wall", 1, 0.75], ["ivy", "corner", 2, 0.7], ["ivy", "column", 3, 0.6, [["storybook", "summer"], ["painterly", "summer"], ["natural", "winter"]]], ["creeper", "wall", 4, 0.85, [["natural", "autumn"]]], ["creeper", "corner", 5, 0.8], ["wisteria", "wall", 6, 1.1, [["natural", "spring"]]], ["wisteria", "beam", 7, 0.9], ["curtain", "beam", 8, 0.8], ["curtain", "wall", 9, 0.8], ["fig", "wall", 10, 0.8], ["fig", "column", 11, 0.75]];
  for (const [species, shape, seed, vigour, looks = []] of alone) {
    const { fits, object, roots, crown } = shapes[shape], solid = new Host(object()), up = SPECIES[species].climb >= 0 && roots.length > 0, climber = grow(solid, { species, seed, roots: (up ? roots : crown ?? roots).map((point) => ({ point })), vigour, floor: 0.02 });
    for (const [style, season] of [first, ...looks]) {
      const tail = style === "natural" && season === "summer" ? "" : `.${style === "natural" ? season : style}`, made = levels(climber, finishes, { style, season });
      yield { separate: true, key: `climber.${species}-${shape}${tail}`, title: `${SPECIES[species].title} for a ${shape}${tail ? ` (${style === "natural" ? season : STYLES[style].title.toLowerCase()})` : ""}`, family: "Grown alone", tags: [species, shape, style, season], license, credit, collision: "none", ...made, data: { ...made.data, fits } };
    }
  }

  // ---- Trees and bushes with leaves of their true size ----
  const plant0 = new Map<string, { levels: THREE.Object3D[]; wind: ReturnType<typeof treeWind>; height: number }>();
  /** The bare shapes, before any style: three levels of a tree, two of a bush. */
  async function shape(id: string) {
    let made = plant0.get(id);
    if (made) return made;
    const name = id.slice(id.indexOf(".") + 1), from = TREES[name]?.from, woody = id.startsWith("tree.");
    const shipped = woody ? (await context.load(sourceOf(from), from, "lod0")).scene : undefined, levels = woody ? ([0, 1, 2] as const).map((l) => tree(shipped!, name, l)) : ([0, 1] as const).map((l) => bush(name.slice(0, -2), { seed: Number(name.at(-1)), level: l }));
    const height = measure(levels[0]).bounds.max[1], wind = height < 3.2 ? { ...treeWind(height), branch: 0.02, flutter: 0.012 } : treeWind(height);
    for (const l of levels) windWeights(l, { height });
    plant0.set(id, made = { levels, wind, height }); return made;
  }
  const looksOf: Record<string, [Style, Season][]> = {
    "tree.oak": [["natural", "spring"], ["natural", "autumn"], ["natural", "winter"], ["storybook", "summer"], ["painterly", "summer"], ["ink", "summer"]],
    "tree.birch": [["natural", "autumn"], ["storybook", "autumn"], ["painterly", "autumn"]], "tree.beech-young": [["natural", "autumn"], ["storybook", "summer"]],
    "tree.apple": [["natural", "spring"], ["storybook", "spring"]],
    "bush.holly-1": [["natural", "winter"], ["storybook", "summer"], ["ink", "summer"]], "bush.hazel-1": [["natural", "autumn"], ["storybook", "summer"], ["painterly", "summer"]],
  };
  for (const id of [...Object.keys(TREES).map((n) => `tree.${n}`), ...Object.keys(BUSHES).flatMap((n) => [`bush.${n}-1`, `bush.${n}-2`])]) {
    const { levels: bare, wind, height } = await shape(id), name = id.slice(id.indexOf(".") + 1), plan = TREES[name], species = plan?.species ?? BUSHES[name.slice(0, -2)].species;
    for (const [style, season] of [first, ...(looksOf[id] ?? [])]) {
      const plain = style === "natural" && season === "summer", wear = (level: number) => rounded(dress(bare[level], { style, season, finishes, key: id, coarse: level > 1 }), level), solid = style === "storybook", steps = solid ? bare.slice(1) : bare;
      yield {
        separate: true, key: plain ? id : `${id}.${style}-${season}`, title: `${plan?.title ?? capital(name.slice(0, -2))}${plain ? "" : `, ${STYLES[style].title.toLowerCase()} ${season}`}`, family: plain ? plan?.family ?? "Bushes" : "Styles and seasons", tags: [species, style, season], license: plan ? license : "MIT AND CC0-1.0", credit: plan ? `${credit}. Wood: Moritz Brantner, asset-tooling` : credit,
        model: wear(solid ? 1 : 0), levels: steps.slice(1).map((_, i) => ({ model: wear(i + (solid ? 2 : 1)), distance: height > 3.2 ? [22, 60][i] : 12 })),
        collision: height > 3.2 ? { boxes: [{ min: [-0.3, 0, -0.3], max: [0.3, 2.6, 0.3], id: "trunk" }] } : "none", data: { wind: windData(wind), style, season, leaf: { species, metres: SPRAYS[species].leaf } },
      };
    }
  }

  // ---- Small plants in every style ----
  const wardrobe: { source: string; name: string; height: number; looks: [Style, Season][] }[] = [
    { source: "greyhaven-meadow", name: "flowers-mixed", height: 0.6, looks: [["storybook", "summer"], ["painterly", "summer"], ["ink", "summer"]] },
    { source: "greyhaven-meadow", name: "grass-tall", height: 0.9, looks: [["storybook", "summer"], ["painterly", "summer"], ["ink", "summer"]] },
    { source: "scans", name: "fern-1", height: 0.5, looks: [["storybook", "summer"], ["painterly", "summer"], ["ink", "summer"]] },
  ];
  for (const { source, name, height, looks } of wardrobe) {
    const from = source === "scans" ? `scan.${name}` : `${source}.kit.${name}`, wind = grassWind(height), load = async (level: string) => { const { scene } = await context.load(source, from, level); windWeights(scene, { height, stiffness: 1.6 }); return scene; };
    const near = await load("lod0"), farther = await load("lod1").catch(() => undefined);
    for (const [style, season] of looks) yield {
      key: `styled.${name.replace(/-1$/, "")}.${style}-${season}`, title: `${capital(name.replace(/-1$/, "").replace(/-/g, " "))}, ${STYLES[style].title.toLowerCase()} ${season}`, family: "Styles and seasons", tags: [style, season], license, credit: source === "scans" ? `${credit}. Shape: Poly Haven (CC0)` : `${credit}. Shape: Moritz Brantner, asset-tooling ${source}`,
      model: rounded(dress(near, { style, season, finishes, key: from })), ...(farther && style !== "storybook" ? { levels: [{ model: rounded(dress(farther, { style, season, finishes, key: from })), distance: 12 }] } : {}),
      collision: "none", data: { wind: windData(wind), style, season },
    };
  }

  // ---- Grass to lay side by side ----
  for (const [style, season] of [["natural", "summer"], ["natural", "spring"], ["natural", "autumn"], ["natural", "winter"], ["storybook", "summer"], ["painterly", "summer"], ["ink", "summer"]] as [Style, Season][]) for (const n of style === "natural" && season === "summer" ? [1, 2, 3] : [1]) {
    const patch = (blades: number, joints?: number, breadth?: number) => rounded(new THREE.Group().add(sward({ seed: n, style, season, blades, joints, breadth })));
    yield { separate: true, key: `cover.sward-${n}.${style}-${season}`, title: `Grass, ${STYLES[style].title.toLowerCase()} ${season}`, family: "Grass by the metre", tags: [style, season, "grass"], license: "MIT", credit: "Moritz Brantner", collision: "none", model: patch(760), levels: [{ model: patch(330, 2, 1.7), distance: 8 }, { model: patch(130, 1, 3), distance: 20 }], data: { wind: windData(grassWind(0.3)), style, season, fits: "a square of 1.3 m, laid 0.9 m apart and turned at random" } };
  }

  // ---- One planted place as data ----
  const height = valley(3), land = ground(34, height, { segments: 110 }), members = community([...Object.keys(TREES).map((n) => `tree.${n}`), ...Object.keys(BUSHES).flatMap((n) => [`bush.${n}-1`, `bush.${n}-2`]), ...["greyhaven-meadow", "greyhaven-marsh-plants", "greyhaven-forest-floor", "scans"].flatMap((s) => context.keys(s))]);
  const plan = plant(new Host(land.mesh), { seed: 5, members, area: [-16, -16, 16, 16], water: 0 }), stand = new THREE.Group();
  stand.add(dress(new THREE.Group().add(land.mesh), { style: "natural", season: "summer", finishes }));
  // The woody plants stand in the model at their lightest. Herbs and grass are in the plan only.
  const woody = plan.filter((p) => /^(tree|bush)\./.test(p.key)), light = new Map<string, THREE.Object3D>();
  for (const { key: id } of woody) if (!light.has(id)) light.set(id, rounded(dress((await shape(id)).levels.at(-1)!, { style: "natural", season: "summer", finishes, key: id }), 2));
  for (const { key: id, position, normal, turn, scale } of woody) { const made = light.get(id)!.clone(); void normal; made.position.fromArray(position); made.rotation.y = turn; made.scale.setScalar(scale); stand.add(made); }
  yield { key: "plan.stream-valley", title: "Stream valley with its planting plan", family: "Planting plans", license, credit: `${credit}, ground by ambientCG (CC0)`, collision: { mesh: coarse(ground(34, height, { segments: 34 }).mesh.geometry) }, model: stand, data: { plan: planData(plan), water: 0 } };
}

export default defineKit({ name: "vegetation-kit", title: "Vegetation", sources, budget: { triangles: 420_000, materials: 14, megabytes: 300 }, grounds: [], pieces });
