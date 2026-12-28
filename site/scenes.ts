import type { ShowScene, View } from "@moritzbrantner/asset-kit-core/stage";
import * as THREE from "three";
import { Breeze, climberMesh, coat, community, dress, ground, HOUSE, Host, instances, litter, plant, type Planted, RUIN, SEASONS, type Season, SPECIES, type SpeciesName, type Style, STYLES, survey, valley } from "../src/index.ts";
import { climb, climbers, dispose, finishes, flag, look, number, place, prototypes, seasonControl, styleControl, SUN, text, wear, windControl } from "./shared.ts";

const wrap = (...objects: THREE.Object3D[]) => { const group = new THREE.Group(); group.add(...objects); return group; };
const hash = (x: number, z: number) => { const v = Math.sin(x * 12.9898 + z * 78.233) * 43758.5453; return v - Math.floor(v); };

/** The ground of a scene in its own style: grass and earth, paper for ink, snow in winter. */
function floor(size: number, season: Season, style: Style, height: (x: number, z: number) => number, path?: (x: number, z: number) => number) {
  const winter = SEASONS[season].snow > 0 && style !== "ink";
  return ground(size, height, {
    segments: Math.round(size * 5), tile: 2.4, round: true, material: winter ? "vegetation-snow" : style === "ink" ? "vegetation-soil" : "vegetation-ground",
    tint: (x, z, y, steep) => {
      const tread = path ? path(x, z) : 0, patch = 0.82 + 0.3 * hash(Math.round(x * 1.3), Math.round(z * 1.3)) * 0.4, k = patch * (1 - tread * 0.35 - Math.min(0.3, steep * 0.35)) * (1 + Math.min(0.1, y * 0.05));
      return winter ? [k * 0.98, k, k * 1.03] : season === "autumn" ? [k * 1.12, k * 0.92, k * 0.72] : [k, k, k * 0.96];
    },
  });
}

const ruin: ShowScene = {
  id: "ruin", title: "The overgrown ruin",
  text: "Six climbers searched this arch for light, hold on to the stone and hang where it ends. Turn the year, grow the ruin back in time, or draw it in another style.",
  mood: "day", duration: 24, start: 3, ground: "forest", groundSize: 150,
  camera: { position: [3.5, 1.75, 8.9], target: [-0.15, 1.75, 0], fov: 38 },
  controls: [seasonControl("summer"), styleControl, { key: "age", label: "Growth", type: "range", min: 0.05, max: 1, step: 0.05, value: 1 }, { key: "seed", label: "Seed", type: "seed", value: 1 }, windControl],
  async build(stage, values) {
    const { style, season } = look(values), seed = number(values, "seed"), age = number(values, "age"), breeze = new Breeze({ strength: number(values, "wind"), direction: [1, -0.35] });
    const [set, stones] = await Promise.all([finishes(stage, style, ["climbers", "stone", "ground", "scans", "trees", "bushes", "old-growth"]), Promise.all(RUIN.stones.map((s) => place(stage, s)))]), wearing = { style, season, finishes: set, seed };
    const host = new Host(stones, { sun: SUN }), list = RUIN.plants.map((p, i) => climb(host, "ruin", p, seed * 31 + i)), scene = new THREE.Group();
    scene.add(...stones.map((s) => wear(s, wearing)), climbers(list, breeze, { ...wearing, age }));
    const moss = coat(host, "moss", { amount: 0.2 + age * 0.34, floor: 0, seed, detail: 0.085 });
    scene.add(wear(wrap(moss), wearing));
    if (SEASONS[season].snow) scene.add(wear(wrap(coat(host, "snow", { amount: 0.95, seed })), wearing));
    // A worn way leads through the arch.
    const way = (x: number, z: number) => Math.max(0, 1 - Math.abs(x - 0.25 * Math.sin(z * 0.5)) / 1.15), rise = (x: number, z: number) => { const r = Math.hypot(x, z); return (0.02 + Math.max(0, r - 5) * 0.035 + Math.sin(x * 0.6 + 1) * Math.cos(z * 0.5) * 0.09 * Math.min(1, r / 6)) * (r > 11 ? Math.max(-0.4, 1 - (r - 11) * 0.9) : 1); };
    const land = floor(30, season, style, rise, way), all = new Host([land.mesh, ...stones], { sun: SUN });
    scene.add(wear(land.mesh, wearing));
    const keys = stage.kit.pieces.map((p) => p.key), herbs = community(keys, (row) => ["Ferns", "Nettles", "Dandelions and dock", "Grass"].includes(row.title)).map((m) => ({ ...m, density: m.density * (m.title === "Grass" ? 1.5 : m.title === "Ferns" ? 1.3 : 0.8) }));
    const plan = plant(all, { seed: seed + 40, members: herbs, area: [-9, -7, 9, 7.6], moisture: 0.1, water: -1, keepOut: (x, z, y) => (y > 0.5 && hash(x, z) > 0.16) || way(x, z) > 0.35 + hash(z, x) * 0.5 });
    const back: [string, number, number, number, number][] = [["greyhaven-trees.kit.oak", -8.5, -10.5, 0.4, 0.8], ["greyhaven-trees.kit.beech", -2.2, -14.5, 1.9, 0.75], ["greyhaven-trees.kit.birch-2", 4.6, -11.5, 0.7, 0.8], ["greyhaven-trees.kit.oak-2", 10.5, -9.5, 2.2, 0.8], ["greyhaven-trees.kit.beech-young", 7.6, -5.8, 0.2, 0.75], ["greyhaven-trees.kit.beech-young-2", -9.6, -4, 0.9, 0.8], ["woodland-bushes.kit.hazel-1", -5.6, -4.8, 0, 1], ["woodland-bushes.kit.holly-2", 3.2, -5.6, 1, 1], ["woodland-bushes.kit.elder-1", 6.6, -2.8, 2, 0.8], ["woodland-bushes.kit.bramble-1", -7.4, 0.4, 0, 0.75]];
    const trees = back.map(([key, x, z, turn, scale]) => ({ member: 0, key, position: [x, rise(x, z) - 0.05, z] as [number, number, number], normal: [0, 1, 0] as [number, number, number], turn, scale, suits: 1 }));
    const from = await prototypes(stage, [...plan, ...trees].map((p) => p.key), breeze, wearing);
    scene.add(instances([...plan, ...trees], from));
    const fallen = SEASONS[season].litter;
    if (fallen && style !== "storybook") scene.add(wear(wrap(litter(all, { count: fallen * 90, seed, within: new THREE.Box3(new THREE.Vector3(-9, -1, -6), new THREE.Vector3(9, 4, 7.5)) })), { ...wearing, season: "summer" }));
    return {
      object: scene, sample: (time) => breeze.sample(time), set: (v) => breeze.set({ strength: number(v, "wind") }),
      facts: () => ({ Climbers: list.length, "Stems, metres": Math.round(list.reduce((n, c) => n + c.nodes.reduce((m, node) => m + (node.parent >= 0 && node.born <= age ? node.point.distanceTo(c.nodes[node.parent].point) : 0), 0), 0)), "Leaves on them": list.reduce((n, c) => n + c.leaves.filter((l) => l.born < age).length, 0).toLocaleString("en"), "Plants on the ground": plan.length }),
      dispose: () => dispose(scene, breeze),
    };
  },
};

type HostPlan = { title: string; parts: Parameters<typeof place>[1][]; near: [number, number, number]; radius: number; camera: View };
const hosts: Record<string, HostPlan> = {
  arch: { title: "Stone arch", parts: [{ key: "shrine.kit.arch", at: [0, 0, 0] }, { key: "shrine.kit.wall", at: [-3.9, 0, 0.05] }], near: [1.6, 0, 0.4], radius: 1.1, camera: { position: [2.6, 2, 8.6], target: [-1.5, 1.9, 0], fov: 36 } },
  statue: { title: "Guardian statue", parts: [{ key: "monuments.kit.statue", at: [0, 0, 0], scale: 1.15 }, { key: "monuments.kit.urn", at: [1.7, 0, 0.3] }, { key: "shrine.kit.fallen-blocks", at: [-1.5, 0, 0.9], turn: 0.6 }], near: [0.4, 0, 0.5], radius: 1.4, camera: { position: [2.7, 1.9, 5.9], target: [0.1, 1.4, 0], fov: 36 } },
  cart: { title: "Handcart and barrels", parts: [{ key: "village-garden.kit.yard.handcart", at: [0, 0, 0], turn: 0.5 }, { key: "village-garden.kit.yard.barrel", at: [1.35, 0, -0.5] }, { key: "village-garden.kit.yard.barrel", at: [1.95, 0, 0.1], turn: 1.2 }, { key: "village-garden.kit.yard.woodpile", at: [-0.7, 0, -1.25], turn: 0.1 }, { key: "village-garden.kit.yard.water-butt", at: [0.75, 0, -1.2] }], near: [0.9, 0, 0.2], radius: 1.5, camera: { position: [2.6, 1.7, 4.6], target: [0.5, 0.5, -0.2], fov: 36 } },
  house: { title: "House", parts: HOUSE.stones, near: [1.4, 0, 3.2], radius: 2.4, camera: { position: [8.4, 2.6, 11.4], target: [0.4, 2.4, 0.6], fov: 36 } },
  oak: { title: "Dead oak", parts: [{ key: "greyhaven-trees.kit.dead-oak-3", at: [0, 0, 0] }], near: [0.3, 0, 0.3], radius: 1.3, camera: { position: [4.6, 2.4, 14.5], target: [0, 3.7, 0], fov: 36 } },
  boulders: { title: "Limestone boulders", parts: [{ key: "limestone-rocks.kit.block-2", at: [0, 0, 0] }, { key: "limestone-rocks.kit.block-3", at: [1.9, 0, 0.7], turn: 1.2 }, { key: "limestone-rocks.kit.block-3", at: [0.35, 1.25, -0.25], turn: 2.4, scale: 0.6 }], near: [0.6, 0, 1.4], radius: 1.6, camera: { position: [2.8, 1.7, 6.4], target: [0.6, 0.75, 0], fov: 36 } },
};
const growth: ShowScene = {
  id: "growth", title: "Growth over anything",
  text: "The timeline is the plant's age. Every moment is the start of the next one: nothing is replayed, tips search step by step and old stems thicken with all they feed. Change the host or the species and it finds another way.",
  mood: "overcast", duration: 16, start: 13, ground: "forest",
  controls: [
    { key: "host", label: "Host", type: "choice", value: "statue", options: Object.entries(hosts).map(([value, { title }]) => ({ value, label: title })) },
    { key: "species", label: "Species", type: "choice", value: "ivy", options: Object.entries(SPECIES).map(([value, { title }]) => ({ value, label: title })) },
    { key: "roots", label: "Plants", type: "range", min: 1, max: 5, step: 1, value: 2 }, { key: "vigour", label: "Vigour", type: "range", min: 0.4, max: 1.3, step: 0.1, value: 0.9 }, { key: "seed", label: "Seed", type: "seed", value: 5 },
    { key: "bare", label: "Show the stems only", type: "toggle", value: false },
  ],
  async build(stage, values) {
    const plan = hosts[text(values, "host")], species = text(values, "species") as SpeciesName, seed = number(values, "seed"), [set, parts] = await Promise.all([finishes(stage, "natural", ["climbers", "stone", "trees"]), Promise.all(plan.parts.map((p) => place(stage, p)))]);
    const wearing = { style: "natural" as const, season: (SPECIES[species].bloom?.season === "spring" ? "spring" : "summer") as Season, finishes: set }, host = new Host(parts, { sun: SUN }), breeze = new Breeze({ strength: 0.2 }), bare = flag(values, "bare");
    const planted: Planted = { species, near: plan.near, radius: SPECIES[species].climb >= 0 ? plan.radius : 9, roots: number(values, "roots"), vigour: number(values, "vigour") }, climber = climb(host, text(values, "host"), planted, seed), scene = new THREE.Group(), living = new THREE.Group();
    scene.add(...parts.map((p) => wear(p, wearing)), living);
    let shown = -1;
    const worst = climber.nodes.reduce((n, node) => (node.attached ? Math.max(n, host.nearest(node.point)!.distance) : n), 0);
    const show = (age: number) => {
      const step = Math.round(age * 90) / 90;
      if (step === shown) return;
      shown = step;
      for (const old of living.children) dispose(old);
      living.clear();
      const mesh = dress(climberMesh(climber, { age: Math.max(0.01, step), season: wearing.season, leaves: !bare }), wearing);
      mesh.traverse((o) => { if ((o as THREE.Mesh).isMesh) o.castShadow = o.receiveShadow = true; });
      living.add(breeze.attach(mesh, { sway: 0, height: 4, branch: 0.055, flutter: 0.009 }));
    };
    show(1);
    return {
      object: scene, camera: plan.camera, sample: (time) => { show(Math.min(1, 0.02 + time / 14)); breeze.sample(time); },
      facts: () => ({ Species: SPECIES[species].title, Age: `${Math.round(shown * 100)} %`, Tips: new Set(climber.nodes.filter((n) => n.born <= shown).map((n) => n.shoot)).size, "Farthest hold": `${(worst * 1000).toFixed(1)} mm from the surface`, "Longest free hang": `${Math.max(0, ...climber.nodes.filter((n) => n.born <= shown).map((n) => n.free)).toFixed(2)} m` }),
      dispose: () => dispose(scene, breeze),
    };
  },
};

const styles: ShowScene = {
  id: "styles", title: "Four styles, four seasons",
  text: "One tree, one bush, herbs and two grown climbers. A style rebuilds shapes as well as colours: storybook has no cut-out leaves at all, ink adds a drawn contour. Seasons work in every style.",
  mood: "day", ground: "grass", duration: 24, camera: { position: [0.6, 3.6, 19], target: [0, 1.75, 0], fov: 32 },
  controls: [{ key: "view", label: "Compare", type: "choice", value: "styles", options: [{ value: "styles", label: "Four styles" }, { value: "seasons", label: "Four seasons" }, { value: "one", label: "One look" }] }, styleControl, seasonControl("summer"), windControl],
  async build(stage, values) {
    const view = text(values, "view"), own = look(values), breeze = new Breeze({ strength: number(values, "wind") }), scene = new THREE.Group();
    const looks: [Style, Season][] = view === "styles" ? (Object.keys(STYLES) as Style[]).map((s) => [s, own.season]) : view === "seasons" ? (Object.keys(SEASONS) as Season[]).map((s) => [own.style, s]) : [[own.style, own.season]];
    await Promise.all(looks.map(async ([style, season], i) => {
      const set = await finishes(stage, style, ["climbers", "stone", "ground", "scans", "trees", "bushes", "old-growth"]), wearing = { style, season, finishes: set, seed: 3 }, island = new THREE.Group();
      const walls = await Promise.all([place(stage, { key: "village-garden.kit.wall-dry.segment", at: [0.35, 0, -0.35], turn: 0.08 }), place(stage, { key: "village-garden.kit.wall-dry.end", at: [1.55, 0, -0.45], turn: 0.08 }), place(stage, { key: "greyhaven-old-growth.kit.boulder-mossy", at: [-1.35, 0, 1.05], turn: 0.6, scale: 0.9 })]);
      const host = new Host(walls, { sun: SUN }), vines = [climb(host, "island", { species: "ivy", near: [-0.2, 0, 0.1], radius: 0.9, roots: 1, vigour: 0.62 }, 4), climb(host, "island", { species: "creeper", near: [1.4, 0, 0], radius: 0.8, roots: 1, vigour: 0.5 }, 9)];
      island.add(...walls.map((w) => wear(w, wearing)), climbers(vines, breeze, wearing), wear(wrap(coat(host, "moss", { amount: 0.4, floor: 0, detail: 0.08 })), wearing));
      if (SEASONS[season].snow) island.add(wear(wrap(coat(host, "snow", { amount: 0.95 })), wearing));
      const land = floor(5.4, season, style, (x, z) => 0.05 - Math.max(0, Math.hypot(x, z) - 1.9) * 0.16 + Math.sin(x * 2) * 0.02), keys = stage.kit.pieces.map((p) => p.key);
      island.add(wear(land.mesh, wearing));
      const plan = plant(new Host([land.mesh, ...walls], { sun: SUN }), { seed: 6, members: community(keys, (r) => ["Ferns", "Dandelions and dock", "Grass"].includes(r.title)), area: [-2.3, -2.3, 2.3, 2.3], density: 0.75, moisture: 0.12, water: -1, keepOut: (x, z, y) => y > 0.3 || Math.hypot(x, z) > 2.3 });
      const set2 = [["village-garden.kit.apple-young", -1.1, -0.9, 0.4, 1], ["woodland-bushes.kit.holly-1", 1.7, -1.5, 0, 0.75], ["greyhaven-meadow.kit.flowers-mixed", 0.5, 1.35, 0.3, 0.8]].map(([key, x, z, turn, scale]) => ({ member: 0, key: String(key), position: [Number(x), 0.02, Number(z)] as [number, number, number], normal: [0, 1, 0] as [number, number, number], turn: Number(turn), scale: Number(scale), suits: 1 }));
      const from = await prototypes(stage, [...plan, ...set2].map((p) => p.key), breeze, wearing);
      island.add(instances([...plan, ...set2], from));
      if (SEASONS[season].litter && style !== "storybook") island.add(wear(wrap(litter(new Host(land.mesh, { sun: SUN }), { count: SEASONS[season].litter * 7, seed: 2 })), { ...wearing, season: "summer" }));
      island.position.set((i - (looks.length - 1) / 2) * 5, 0, 0);
      if (looks.length === 1) island.scale.setScalar(1.9);
      scene.add(island);
    }));
    return { object: scene, sample: (time) => breeze.sample(time), set: (v) => breeze.set({ strength: number(v, "wind") }), facts: () => ({ "From left to right": looks.map(([style, season]) => (view === "seasons" ? season : STYLES[style].title)).join(", "), ...(view === "one" ? { About: STYLES[own.style].note } : {}) }), dispose: () => dispose(scene, breeze) };
  },
};

const wind: ShowScene = {
  id: "wind", title: "One wind for everything",
  text: "Gust fronts cross the meadow and reach tree, grass and curtain in turn. Roots and attached stems stay where they hold. The motion is the foliage wind of render-engine, so a game sees what you see here.",
  mood: "day", duration: 40, start: 4, ground: "grass", camera: { position: [-7.5, 2.1, 11], target: [0.4, 2, -0.6], fov: 40 },
  controls: [
    { key: "strength", label: "Strength", type: "range", min: 0, max: 1.6, step: 0.05, value: 0.8, live: true }, { key: "gusts", label: "Gusts", type: "range", min: 0, max: 2, step: 0.1, value: 1.2, live: true }, { key: "spacing", label: "Between gusts", type: "range", min: 6, max: 40, step: 1, value: 14, unit: " m", live: true }, { key: "from", label: "Blows towards", type: "range", min: 0, max: 360, step: 5, value: 20, unit: "°", live: true },
    { key: "weights", label: "Show the wind weights", type: "toggle", value: false },
  ],
  async build(stage, values) {
    const breeze = new Breeze(), wearing = { style: "natural" as const, season: "summer" as Season, finishes: await finishes(stage, "natural", ["climbers", "stone", "ground", "scans", "trees", "bushes"]) }, scene = new THREE.Group();
    const stones = await Promise.all([place(stage, { key: "shrine.kit.arch", at: [3.4, 0, -1.4], turn: -0.5 }), place(stage, { key: "shrine.kit.pillar-broken", at: [0.7, 0, 0.6], turn: 0.4 })]), host = new Host(stones, { sun: SUN });
    const vines = [climb(host, "wind", { species: "curtain", near: [3.4, 3.8, -1.2], radius: 2.6, roots: 4, from: "crown", vigour: 1 }, 7), climb(host, "wind", { species: "ivy", near: [0.7, 0, 1], radius: 0.9, roots: 1, vigour: 0.7 }, 3)];
    scene.add(...stones.map((s) => wear(s, wearing)), climbers(vines, breeze, wearing));
    const land = floor(26, "summer", "natural", (x, z) => 0.1 + Math.sin(x * 0.35) * Math.cos(z * 0.3) * 0.12 - Math.max(0, Math.hypot(x, z) - 9) * 0.12), all = new Host([land.mesh, ...stones], { sun: SUN }), keys = stage.kit.pieces.map((p) => p.key);
    scene.add(wear(land.mesh, wearing));
    const members = community(keys, (r) => ["Meadow flowers", "Tall grass", "Grass"].includes(r.title)).map((m) => ({ ...m, density: m.density * (m.title === "Tall grass" ? 3.2 : 1), moisture: [-1, 0, 1, 2] as [number, number, number, number], light: [0.1, 0.3, 2, 3] as [number, number, number, number], patch: m.title === "Meadow flowers" ? 5 : undefined }));
    const plan = plant(all, { seed: 12, members, area: [-9, -8, 9, 8], water: -1, keepOut: (x, z, y) => y > 0.5 }), trees = [["greyhaven-trees.kit.birch", -3.6, -4.2, 0.3, 0.66], ["greyhaven-trees.kit.birch-3", -1.7, -6, 1.3, 0.6], ["greyhaven-trees.kit.oak-young", 8.4, -5, 0.8, 0.95]].map(([key, x, z, turn, scale]) => ({ member: 0, key: String(key), position: [Number(x), 0, Number(z)] as [number, number, number], normal: [0, 1, 0] as [number, number, number], turn: Number(turn), scale: Number(scale), suits: 1 }));
    scene.add(instances([...plan, ...trees], await prototypes(stage, [...plan, ...trees].map((p) => p.key), breeze, wearing)));
    if (flag(values, "weights")) scene.traverse((o) => { // Red bends, green flutters, black holds.
      const mesh = o as THREE.Mesh; if (!mesh.isMesh) return;
      const { position, _wind } = mesh.geometry.attributes, geometry = mesh.geometry.clone(), colour = new Float32Array(position.count * 3);
      for (let i = 0; i < position.count; i++) colour.set(_wind ? [0.04 + _wind.getX(i), 0.04 + _wind.getY(i) * 0.75, 0.05] : [0.12, 0.12, 0.14], i * 3);
      geometry.setAttribute("color", new THREE.BufferAttribute(colour, 3)); mesh.geometry = geometry;
      for (const m of [mesh.material].flat() as THREE.MeshStandardMaterial[]) { m.vertexColors = true; m.onBeforeCompile = ((was) => (program, renderer) => { was.call(m, program, renderer); program.fragmentShader = program.fragmentShader.replace("#include <color_fragment>", "diffuseColor.rgb = vColor.rgb;"); })(m.onBeforeCompile); m.customProgramCacheKey = () => `weights-${m.alphaTest > 0}`; }
    });
    const set = (v: typeof values) => { const a = THREE.MathUtils.degToRad(number(v, "from")); breeze.set({ strength: number(v, "strength"), gustStrength: number(v, "gusts"), gustSpacing: number(v, "spacing"), direction: [Math.cos(a), -Math.sin(a)] }); };
    set(values);
    return { object: scene, sample: (time) => breeze.sample(time), set, facts: () => ({ "Moving plants": plan.length + trees.length + vines.length }), dispose: () => dispose(scene, breeze) };
  },
};

const planting: ShowScene = {
  id: "planting", title: "Who grows where",
  text: "Every species looks for the slope, light and moisture it likes and keeps its distance. Trees settle first and shade the rest. Raise the moisture and the reeds climb the bank, or lay a map over the ground to see what the plants see.",
  mood: "day", duration: 24, ground: "none", camera: { position: [-3.5, 7.2, 21], target: [0.2, 1.3, -1], fov: 40 },
  controls: [{ key: "moisture", label: "Moisture", type: "range", min: -1, max: 1, step: 0.1, value: 0 }, { key: "light", label: "Light", type: "range", min: -1, max: 1, step: 0.1, value: 0 }, { key: "density", label: "Density", type: "range", min: 0.2, max: 1.4, step: 0.1, value: 1 }, seasonControl("summer"), { key: "map", label: "Lay over the ground", type: "choice", value: "none", options: [{ value: "none", label: "Nothing" }, { value: "moisture", label: "Moisture" }, { value: "light", label: "Light" }, { value: "slope", label: "Slope" }] }, { key: "seed", label: "Seed", type: "seed", value: 3 }],
  async build(stage, values) {
    const seed = number(values, "seed"), season = text(values, "season") as Season, map = text(values, "map"), breeze = new Breeze({ strength: 0.35 }), wearing = { style: "natural" as const, season, finishes: await finishes(stage, "natural", ["climbers", "ground", "scans", "trees", "bushes"]) }, scene = new THREE.Group();
    const land = floor(36, season, "natural", valley(seed)), host = new Host(land.mesh, { sun: SUN }), members = community(stage.kit.pieces.map((p) => p.key)), conditions = { seed: seed + 2, moisture: number(values, "moisture"), light: number(values, "light"), water: 0 };
    const plan = plant(host, { ...conditions, members, area: [-15.5, -15.5, 15.5, 15.5], density: number(values, "density"), keepOut: (x, z) => Math.hypot(x, z) > 16.6 });
    if (map !== "none") { // One colour from pale to strong, by what the ground offers.
      const { position } = land.mesh.geometry.attributes, colour = new Float32Array(position.count * 3), low = new THREE.Color("#efe6cf"), high = new THREE.Color({ moisture: "#1f6f9f", light: "#e0a21c", slope: "#a6402c" }[map]), c = new THREE.Color();
      for (let i = 0; i < position.count; i++) { const site = survey(host, position.getX(i), position.getZ(i), conditions), v = !site ? 0 : map === "slope" ? Math.min(1, Math.acos(site.normal.y) / 0.8) : site[map as "light" | "moisture"]; c.lerpColors(low, high, v).toArray(colour, i * 3); }
      land.mesh.geometry.setAttribute("color", new THREE.BufferAttribute(colour, 3));
      (land.mesh.material as THREE.MeshStandardMaterial).name = "map";
    }
    scene.add(wear(land.mesh, wearing));
    const water = new THREE.Mesh(new THREE.CircleGeometry(17.9, 64).rotateX(-Math.PI / 2), new THREE.MeshPhysicalMaterial({ name: "water", color: season === "winter" ? "#93a9b4" : "#1d2f2a", roughness: season === "winter" ? 0.35 : 0.04, metalness: 0, transparent: true, opacity: season === "winter" ? 0.95 : 0.82 }));
    water.receiveShadow = true;
    scene.add(water, instances(plan, await prototypes(stage, plan.map((p) => p.key), breeze, wearing)));
    const counts = [...Map.groupBy(plan, (p) => members[p.member].title)].sort((a, b) => b[1].length - a[1].length).slice(0, 7);
    return { object: scene, sample: (time) => breeze.sample(time), facts: () => ({ Plants: plan.length, ...Object.fromEntries(counts.map(([title, list]) => [title, list.length])) }), dispose: () => dispose(scene, breeze) };
  },
};

const settle: ShowScene = {
  id: "settle", title: "Moss, snow and leaves",
  text: "Moss looks for damp, shaded and level places, snow for open sky, leaves for a ledge to lie on. Turn the sun and watch the moss move to the other side.",
  mood: "overcast", ground: "forest", camera: { position: [2.6, 2, 6.4], target: [0.15, 1.05, 0], fov: 36 },
  controls: [{ key: "moss", label: "Moss", type: "range", min: 0, max: 1, step: 0.05, value: 0.6 }, { key: "snow", label: "Snow", type: "range", min: 0, max: 1, step: 0.05, value: 0 }, { key: "leaves", label: "Fallen leaves", type: "range", min: 0, max: 400, step: 20, value: 160 }, { key: "sun", label: "Sun from", type: "range", min: 0, max: 360, step: 10, value: 40, unit: "°" }, styleControl, { key: "seed", label: "Seed", type: "seed", value: 2 }],
  async build(stage, values) {
    const style = text(values, "style") as Style, seed = number(values, "seed"), a = THREE.MathUtils.degToRad(number(values, "sun")), sun = new THREE.Vector3(Math.cos(a), 0.9, Math.sin(a)), wearing = { style, season: "summer" as Season, finishes: await finishes(stage, style, ["climbers", "stone", "scans", "ground"]) }, scene = new THREE.Group();
    const parts = await Promise.all(([{ key: "monuments.kit.statue", at: [-0.9, 0, -0.9], turn: 0.25 }, { key: "shrine.kit.altar", at: [1.1, 0, -0.5], turn: -0.25 }, { key: "monuments.kit.urn", at: [2.65, 0, -1.1], turn: 0.4, scale: 0.9 }, { key: "shrine.kit.fallen-blocks", at: [-2.3, 0, 0.9], turn: 1.1, scale: 0.9 }, { key: "greyhaven-deadwood.kit.stump-oak", at: [0.35, 0, 1.35], turn: 0.7, scale: 0.8 }, { key: "greyhaven-deadwood.kit.log-hollow", at: [2.5, 0, 1.1], turn: 1.9, scale: 0.7 }] as const).map((p) => place(stage, { ...p, at: [...p.at] })));
    const host = new Host(parts, { sun }), counts: Record<string, string> = {};
    scene.add(...parts.map((p) => wear(p, wearing)));
    for (const kind of ["moss", "snow"] as const) { const amount = number(values, kind); if (!amount) continue; const shell = coat(host, kind, { amount, seed, floor: 0, detail: 0.06 }); counts[kind === "moss" ? "Moss, triangles" : "Snow, triangles"] = (shell.geometry.index!.count / 3).toLocaleString("en"); if (shell.geometry.index!.count) scene.add(wear(wrap(shell), wearing)); }
    const count = number(values, "leaves");
    if (count) scene.add(wear(wrap(litter(host, { count, seed })), wearing));
    return { object: scene, facts: () => counts, dispose: () => dispose(scene) };
  },
};

const house: ShowScene = {
  id: "house", title: "A house and its climbers",
  text: "The same three plants through the year: wisteria flowers along the eaves, ivy keeps the damp corner, creeper turns scarlet on the chimney. Windows stay clear only where a gardener would cut, so cut with the growth slider.",
  mood: "day", duration: 24, ground: "none", camera: { position: [9.4, 2.5, 11.6], target: [0.4, 2.35, 0.6], fov: 34 },
  controls: [seasonControl("spring"), { key: "age", label: "Growth", type: "range", min: 0.1, max: 1, step: 0.05, value: 1 }, { key: "moss", label: "Moss on the roof", type: "range", min: 0, max: 1, step: 0.05, value: 0.45 }, { key: "seed", label: "Seed", type: "seed", value: 1 }, windControl],
  async build(stage, values) {
    const season = text(values, "season") as Season, seed = number(values, "seed"), age = number(values, "age"), breeze = new Breeze({ strength: number(values, "wind") }), [set, parts] = await Promise.all([finishes(stage, "natural", ["climbers", "ground", "scans", "trees", "bushes"]), Promise.all(HOUSE.stones.map((s) => place(stage, s)))]);
    const wearing = { style: "natural" as const, season, finishes: set, seed }, host = new Host(parts, { sun: SUN }), list = HOUSE.plants.map((p, i) => climb(host, "house", p, seed * 17 + i)), scene = new THREE.Group();
    scene.add(...parts.map((p) => wear(p, wearing)), climbers(list, breeze, { ...wearing, age }));
    const roof = new THREE.Box3(new THREE.Vector3(-5, 3.2, -4), new THREE.Vector3(5, 7, 4)), foot = new THREE.Box3(new THREE.Vector3(-5, -1, -4), new THREE.Vector3(6, 0.55, 4)), amount = number(values, "moss");
    if (amount) for (const [within, k] of [[roof, 0.92], [foot, 0.85]] as const) { const shell = coat(host, "moss", { amount: amount * k, floor: 0, seed, within, detail: 0.1 }); if (shell.geometry.index!.count) scene.add(wear(wrap(shell), wearing)); }
    if (SEASONS[season].snow) scene.add(wear(wrap(coat(host, "snow", { amount: 1, seed, detail: 0.11 })), wearing));
    const inside = (x: number, z: number) => Math.abs(x) < 4.15 && Math.abs(z) < 3.2, way = (x: number, z: number) => (z > 2.6 ? Math.max(0, 1 - Math.abs(x - Math.sin((z - 3) * 0.35) * 1.1) / 1.05) : 0), rise = (x: number, z: number) => Math.sin(x * 0.3) * Math.cos(z * 0.24) * 0.16 * Math.min(1, Math.max(0, Math.hypot(x, z) - 6) / 4) - 0.01;
    const land = floor(40, season, "natural", rise, way), all = new Host([land.mesh, ...parts], { sun: SUN }), keys = stage.kit.pieces.map((p) => p.key);
    scene.add(wear(land.mesh, wearing));
    const members = community(keys, (r) => ["Ferns", "Nettles", "Dandelions and dock", "Grass", "Meadow flowers"].includes(r.title)).map((m) => (m.title === "Grass" ? { ...m, density: 300, moisture: [-1, 0, 1, 2] as [number, number, number, number] } : m.title === "Meadow flowers" ? { ...m, density: 22 } : m));
    const plan = plant(all, { seed: seed + 7, members, area: [-8, -5, 10, 9.5], water: -1, moisture: 0.1, keepOut: (x, z, y) => y > 0.4 || inside(x, z) || way(x, z) > 0.3 });
    const back = ([["village-garden.kit.apple", -7.2, -3.6, 0.5, 0.95], ["greyhaven-trees.kit.birch", -4.6, -9.5, 0.2, 0.85], ["greyhaven-trees.kit.oak", 3, -13, 1.2, 0.9], ["greyhaven-trees.kit.beech", 11, -11, 2, 0.8], ["village-garden.kit.pear", 8.6, -4.2, 1, 0.8], ["greyhaven-trees.kit.beech-2", -13, -10, 0, 0.85], ["woodland-bushes.kit.hazel-2", -6.6, 1.6, 0.4, 0.75], ["woodland-bushes.kit.hawthorn-1", 7.3, -1.6, 1, 0.8], ["woodland-bushes.kit.elder-2", 0.4, -6.4, 2, 1]] as const).map(([key, x, z, turn, scale]) => ({ member: 0, key, position: [x, rise(x, z) - 0.03, z] as [number, number, number], normal: [0, 1, 0] as [number, number, number], turn, scale, suits: 1 }));
    scene.add(instances([...plan, ...back], await prototypes(stage, [...plan, ...back].map((p) => p.key), breeze, wearing)));
    const fallen = SEASONS[season].litter;
    if (fallen) scene.add(wear(wrap(litter(all, { count: fallen * 70, seed, within: new THREE.Box3(new THREE.Vector3(-8, -1, -4), new THREE.Vector3(10, 6, 9)) })), { ...wearing, season: "summer" }));
    return { object: scene, sample: (time) => breeze.sample(time), set: (v) => breeze.set({ strength: number(v, "wind") }), facts: () => ({ Climbers: list.map((c) => c.species.title).join(", "), Leaves: list.reduce((n, c) => n + c.leaves.filter((l) => l.born < age).length, 0).toLocaleString("en") }), dispose: () => dispose(scene, breeze) };
  },
};

export const scenes = [ruin, house, growth, styles, wind, planting, settle];
