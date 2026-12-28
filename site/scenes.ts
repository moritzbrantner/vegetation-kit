import type { ShowScene, View } from "@moritzbrantner/asset-kit-core/stage";
import { random } from "@moritzbrantner/asset-kit-core";
import * as THREE from "three";
import { Breeze, carpet, climberMesh, coat, community, dress, grassWind, ground, HOUSE, Host, instances, litter, type Plant, plant, type Planted, RUIN, SEASONS, type Season, SPECIES, type SpeciesName, type Style, STYLES, survey, sward, valley } from "../src/index.ts";
import { climb, climbers, dispose, finishes, flag, glade, look, number, place, prototypes, seasonControl, stand, styleControl, SUN, text, wear, windControl } from "./shared.ts";

const wrap = (...objects: THREE.Object3D[]) => { const group = new THREE.Group(); group.add(...objects); return group; };
const hash = (x: number, z: number) => { const v = Math.sin(x * 12.9898 + z * 78.233) * 43758.5453; return v - Math.floor(v); };

/** The ground of a scene in its own style: grass and earth, paper for ink, snow in winter. */
function floor(size: number, season: Season, style: Style, height: (x: number, z: number) => number, path?: (x: number, z: number) => number, gather = 0) {
  const winter = SEASONS[season].snow > 0 && style !== "ink";
  return ground(size, height, {
    segments: gather ? 200 : Math.round(size * 5), gather, tile: 2.4, round: true, material: winter ? "vegetation-snow" : style === "ink" ? "vegetation-soil" : "vegetation-ground",
    tint: (x, z, y, steep) => {
      const tread = path ? path(x, z) : 0, patch = 0.82 + 0.3 * hash(Math.round(x * 1.3), Math.round(z * 1.3)) * 0.4, k = patch * (1 - tread * 0.35 - Math.min(0.3, steep * 0.35)) * (1 + Math.min(0.1, y * 0.05));
      return winter ? [k * 0.98, k, k * 1.03] : season === "autumn" ? [k * 0.92, k * 0.78, k * 0.48] : [k * 0.7, k * 0.8, k * 0.48];
    },
  });
}

const ruin: ShowScene = {
  id: "ruin", title: "The overgrown ruin",
  text: "Six climbers searched this arch for light, hold on to the stone and hang where it ends. Turn the year, grow the ruin back in time, or draw it in another style.",
  mood: "day", duration: 24, start: 3, haze: 0.013, ground: "none",
  camera: { position: [3.1, 1.7, 9.6], target: [-0.1, 1.95, 0], fov: 38 },
  controls: [seasonControl("summer"), styleControl, { key: "age", label: "Growth", type: "range", min: 0.05, max: 1, step: 0.05, value: 1 }, { key: "seed", label: "Seed", type: "seed", value: 1 }, windControl],
  async build(stage, values) {
    const { style, season } = look(values), seed = number(values, "seed"), age = number(values, "age"), breeze = new Breeze({ strength: number(values, "wind"), direction: [1, -0.35] });
    const [set, stones] = await Promise.all([finishes(stage, style, ["climbers", "stone", "ground", "scans", "sprays", "trees"]), Promise.all(RUIN.stones.map((s) => place(stage, s)))]), wearing = { style, season, finishes: set, seed };
    const host = new Host(stones, { sun: SUN }), list = RUIN.plants.map((p, i) => climb(host, "ruin", p, seed * 31 + i)), scene = new THREE.Group();
    scene.add(...stones.map((s) => wear(s, wearing)), climbers(list, breeze, { ...wearing, age }));
    const moss = coat(host, "moss", { amount: 0.2 + age * 0.34, floor: 0, seed, detail: 0.12 });
    scene.add(wear(wrap(moss), wearing));
    if (SEASONS[season].snow) scene.add(wear(wrap(coat(host, "snow", { amount: 0.95, seed })), wearing));
    // A worn way leads through the arch.
    const way = (x: number, z: number) => Math.max(0, 1 - (Math.abs(x - 0.25 * Math.sin(z * 0.5)) / 0.95) ** 2), around = await glade(stage, breeze, wearing, { open: 9.5, way, seed: seed + 2, focus: [1, 4.5] }), all = new Host([around.land.mesh, ...stones], { sun: SUN });
    scene.add(around.group);
    const keys = stage.kit.pieces.map((p) => p.key), herbs = community(keys, (row) => ["Ferns", "Nettles", "Dandelions and dock", "Meadow flowers"].includes(row.title)).map((m) => ({ ...m, density: m.density * ({ Ferns: 0.6, Nettles: 0.5, "Meadow flowers": 1.1 }[m.title] ?? 0.45) }));
    const plan = plant(all, { seed: seed + 40, members: herbs, area: [-8, -6, 8, 8], moisture: 0.1, water: -1, keepOut: (x, z, y) => (y > 0.6 && hash(x, z) > 0.16) || way(x, z) > 0.25 + hash(z, x) * 0.4 });
    scene.add(await stand(stage, plan, [3.1, 0, 9.6], breeze, wearing));
    const fallen = SEASONS[season].litter;
    if (fallen && style !== "storybook") scene.add(wear(wrap(litter(all, { count: fallen * 90, seed, within: new THREE.Box3(new THREE.Vector3(-9, -1, -6), new THREE.Vector3(9, 4, 7.5)) })), { ...wearing, season: "summer" }));
    return {
      object: scene, sample: (time) => breeze.sample(time), set: (v) => breeze.set({ strength: number(v, "wind") }),
      facts: () => ({ Climbers: list.length, "Stems, metres": Math.round(list.reduce((n, c) => n + c.nodes.reduce((m, node) => m + (node.parent >= 0 && node.born <= age ? node.point.distanceTo(c.nodes[node.parent].point) : 0), 0), 0)), "Leaves on them": list.reduce((n, c) => n + c.leaves.filter((l) => l.born < age).length, 0).toLocaleString("en"), "Plants on the ground": plan.length }),
      dispose: () => dispose(scene, breeze),
    };
  },
};

type HostPlan = { title: string; parts: Parameters<typeof place>[1][]; near: [number, number, number]; radius: number; camera: View; open?: number };
const hosts: Record<string, HostPlan> = {
  arch: { title: "Stone arch", parts: [{ key: "shrine.kit.arch", at: [0, 0, 0] }, { key: "shrine.kit.wall", at: [-3.9, 0, 0.05] }], near: [1.6, 0, 0.4], radius: 1.1, camera: { position: [2.6, 2, 8.6], target: [-1.5, 1.9, 0], fov: 36 } },
  statue: { title: "Guardian statue", parts: [{ key: "monuments.kit.statue", at: [0, 0, 0], scale: 1.15 }, { key: "monuments.kit.urn", at: [1.7, 0, 0.3] }, { key: "shrine.kit.fallen-blocks", at: [-1.5, 0, 0.9], turn: 0.6 }], near: [0.4, 0, 0.5], radius: 1.4, camera: { position: [2.7, 1.9, 5.9], target: [0.1, 1.4, 0], fov: 36 } },
  cart: { title: "Handcart and barrels", parts: [{ key: "village-garden.kit.yard.handcart", at: [0, 0, 0], turn: 0.5 }, { key: "village-garden.kit.yard.barrel", at: [1.35, 0, -0.5] }, { key: "village-garden.kit.yard.barrel", at: [1.95, 0, 0.1], turn: 1.2 }, { key: "village-garden.kit.yard.barrel", at: [-0.45, 0, -1.3], turn: 2.3 }, { key: "village-garden.kit.yard.water-butt", at: [0.75, 0, -1.2] }], near: [0.9, 0, 0.2], radius: 1.5, camera: { position: [2.6, 1.7, 4.6], target: [0.5, 0.5, -0.2], fov: 36 } },
  house: { title: "House", parts: HOUSE.stones, near: [1.4, 0, 3.2], radius: 2.4, camera: { position: [8.4, 2.6, 11.4], target: [0.4, 2.4, 0.6], fov: 36 }, open: 13 },
  oak: { title: "Dead oak", parts: [{ key: "greyhaven-trees.kit.dead-oak-3", at: [0, 0, 0] }], near: [0.3, 0, 0.3], radius: 1.3, camera: { position: [4.6, 2.4, 14.5], target: [0, 3.7, 0], fov: 36 }, open: 12 },
  boulders: { title: "Limestone boulders", parts: [{ key: "limestone-rocks.kit.block-2", at: [0, 0, 0] }, { key: "limestone-rocks.kit.block-3", at: [1.9, 0, 0.7], turn: 1.2 }, { key: "limestone-rocks.kit.block-3", at: [0.35, 1.25, -0.25], turn: 2.4, scale: 0.6 }], near: [0.6, 0, 1.4], radius: 1.6, camera: { position: [2.8, 1.7, 6.4], target: [0.6, 0.75, 0], fov: 36 } },
};
const growth: ShowScene = {
  id: "growth", title: "Growth over anything",
  text: "The timeline is the plant's age. Every moment is the start of the next one: nothing is replayed, tips search step by step and old stems thicken with all they feed. Change the host or the species and it finds another way.",
  mood: "day", duration: 16, start: 13, haze: 0.014, ground: "none",
  controls: [
    { key: "host", label: "Host", type: "choice", value: "statue", options: Object.entries(hosts).map(([value, { title }]) => ({ value, label: title })) },
    { key: "species", label: "Species", type: "choice", value: "ivy", options: Object.entries(SPECIES).map(([value, { title }]) => ({ value, label: title })) },
    { key: "roots", label: "Plants", type: "range", min: 1, max: 5, step: 1, value: 2 }, { key: "vigour", label: "Vigour", type: "range", min: 0.4, max: 1.3, step: 0.1, value: 0.9 }, { key: "seed", label: "Seed", type: "seed", value: 5 },
    { key: "bare", label: "Show the stems only", type: "toggle", value: false },
  ],
  async build(stage, values) {
    const plan = hosts[text(values, "host")], species = text(values, "species") as SpeciesName, seed = number(values, "seed"), [set, parts] = await Promise.all([finishes(stage, "natural", ["climbers", "stone", "trees", "bushes", "ground"]), Promise.all(plan.parts.map((p) => place(stage, p)))]);
    const wearing = { style: "natural" as const, season: (SPECIES[species].bloom?.season === "spring" ? "spring" : "summer") as Season, finishes: set }, host = new Host(parts, { sun: SUN }), breeze = new Breeze({ strength: 0.2 }), bare = flag(values, "bare");
    const planted: Planted = { species, near: plan.near, radius: SPECIES[species].climb >= 0 ? plan.radius : 9, roots: number(values, "roots"), vigour: number(values, "vigour") }, climber = climb(host, text(values, "host"), planted, seed), scene = new THREE.Group(), living = new THREE.Group();
    const inside = text(values, "host") === "house" ? (x: number, z: number) => Math.abs(x) < 4.15 && Math.abs(z) < 3.2 : undefined;
    scene.add(...parts.map((p) => wear(p, wearing)), living, (await glade(stage, breeze, wearing, { open: plan.open ?? 7.5, seed: 11, focus: [plan.camera.position[0] * 0.4, plan.camera.position[2] * 0.5], keepOut: inside })).group);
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

/** A round piece of land with the earth under it. Turf and earth share the corners of the rim. */
function island(radius: number, depth: number, height: (x: number, z: number) => number, material: string, tint: [number, number, number]) {
  const around = 120, rings = 22, position: number[] = [], normal: number[] = [], uv: number[] = [], colour: number[] = [], index: number[] = [], e = 0.02;
  for (let j = 0; j <= rings; j++) for (let i = 0; i <= around; i++) {
    const a = (i / around) * Math.PI * 2, r = (j / rings) * radius, x = Math.cos(a) * r, z = Math.sin(a) * r, n = new THREE.Vector3(height(x - e, z) - height(x + e, z), e * 2, height(x, z - e) - height(x, z + e)).normalize(), k = 0.86 + 0.2 * hash(Math.round(x * 1.6), Math.round(z * 1.6)) * 0.6;
    position.push(x, height(x, z), z); normal.push(...n.toArray()); uv.push(x / 2.4, z / 2.4); colour.push(tint[0] * k, tint[1] * k, tint[2] * k);
    if (i && j) { const p = j * (around + 1) + i, q = p - around - 1; index.push(q - 1, q, p, q - 1, p, p - 1); }
  }
  const turf = new THREE.BufferGeometry();
  for (const [name, list, size] of [["position", position, 3], ["normal", normal, 3], ["uv", uv, 2], ["color", colour, 3]] as const) turf.setAttribute(name, new THREE.Float32BufferAttribute(list, size));
  turf.setIndex(index);
  const land = new THREE.Mesh(turf, new THREE.MeshStandardMaterial({ name: material, vertexColors: true, roughness: 0.95 })), wall = new THREE.CylinderGeometry(radius, radius, depth, around, 6, true), at = wall.attributes.position;
  for (let i = 0; i < at.count; i++) {
    const a = Math.atan2(at.getZ(i), at.getX(i)), t = 0.5 - at.getY(i) / depth, x = Math.cos(a) * radius, z = Math.sin(a) * radius, k = 1 - 0.1 * t * t + (0.03 * Math.sin(a * 9 + t * 4) + 0.022 * Math.sin(a * 23 - t * 9)) * Math.min(1, t * 4);
    at.setXYZ(i, x * k, height(x, z) * (1 - t) - depth * t, z * k); wall.attributes.uv.setXY(i, (a * radius) / 1.3, (t * depth) / 1.3);
  }
  wall.computeVertexNormals();
  const earth = new THREE.Mesh(wall, new THREE.MeshStandardMaterial({ name: "vegetation-soil", color: "#b59a80", roughness: 1 }));
  land.name = "ground"; earth.name = "sod";
  return { land, earth };
}
const smooth = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
/** A small enamel sign on the rim of an island. */
function sign(text: string, side: number) {
  const canvas = document.createElement("canvas"); canvas.width = 512; canvas.height = 128;
  const pen = canvas.getContext("2d")!; pen.fillStyle = "#f4efe2"; pen.fillRect(0, 0, 512, 128); pen.strokeStyle = "#2c3a26"; pen.lineWidth = 8; pen.strokeRect(10, 10, 492, 108);
  pen.fillStyle = "#26331f"; pen.font = "600 72px Georgia, serif"; pen.textAlign = "center"; pen.textBaseline = "middle"; pen.fillText(text.replace(/^./, (c) => c.toUpperCase()), 256, 68);
  const map = new THREE.CanvasTexture(canvas); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 8;
  const plate = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.475, 0.04), ["#cfc8b6", "#cfc8b6", "#cfc8b6", "#cfc8b6", undefined, "#cfc8b6"].map((color) => new THREE.MeshStandardMaterial(color ? { name: "sign", color, roughness: 0.6 } : { name: "sign", map, roughness: 0.5 })));
  plate.position.set(-side * 0.4, -0.36, 3.08); return plate;
}
/** A painted screen behind an island: the sky as each style would make it. */
function screen(style: Style, season: Season) {
  const size = 1024, canvas = document.createElement("canvas"); canvas.width = canvas.height = size;
  const pen = canvas.getContext("2d")!, rng = random(`${style}/screen`), sky = { spring: ["#6fb4e8", "#d5ecf5"], summer: ["#2f7fd0", "#bfe0f2"], autumn: ["#6d9cc6", "#f6dcae"], winter: ["#7f9fbd", "#e6edf2"] }[season], land = { spring: ["#a9c9a0", "#86b56a"], summer: ["#8fb09a", "#6b9a55"], autumn: ["#c9ad86", "#b98242"], winter: ["#c3d0da", "#eef3f6"] }[season];
  const ridge = (n: number, x: number) => size * (0.7 + n * 0.09) - Math.sin(x * 0.0061 + n * 2.1) * 46 - Math.sin(x * 0.017 + n * 5) * 15;
  if (style === "natural") {
    const fade = pen.createLinearGradient(0, 0, 0, size * 0.78); fade.addColorStop(0, sky[0]); fade.addColorStop(1, sky[1]); pen.fillStyle = fade; pen.fillRect(0, 0, size, size);
    for (const [cx, cy, wide] of [[250, 270, 190], [760, 400, 230], [600, 130, 130]]) for (let k = 0; k < 150; k++) {
      const x = cx + (rng() + rng() - 1) * wide, y = cy - (1 - Math.abs(x - cx) / wide) * wide * 0.42 * rng(), r = wide * rng.range(0.08, 0.22), puff = pen.createRadialGradient(x, y, 0, x, y, r); puff.addColorStop(0, `rgba(255,255,255,${0.13 + (cy - y) / wide * 0.25})`); puff.addColorStop(1, "rgba(255,255,255,0)"); pen.fillStyle = puff; pen.fillRect(x - r, y - r, r * 2, r * 2);
    }
    for (let n = 0; n < 2; n++) { pen.filter = `blur(${4 - n * 2}px)`; pen.fillStyle = land[n]; pen.beginPath(); pen.moveTo(0, size); for (let x = 0; x <= size; x += 8) pen.lineTo(x, ridge(n, x) - rng() * 5); pen.lineTo(size, size); pen.fill(); }
    pen.filter = "none";
  } else if (style === "storybook") {
    const bands = 5, a = new THREE.Color(season === "autumn" ? "#35a9b8" : season === "winter" ? "#5a9ed0" : "#18a9d6"), b = new THREE.Color(season === "autumn" ? "#ffd98a" : "#c9f1ee");
    for (let k = 0; k < bands; k++) { pen.fillStyle = `#${a.clone().lerp(b, k / (bands - 1)).getHexString()}`; pen.beginPath(); pen.moveTo(0, size); pen.lineTo(0, k * 150 + 30 * Math.sin(k * 3)); pen.lineTo(size * 0.42, k * 150 - 34); pen.lineTo(size, k * 150 + 26 * Math.cos(k * 2)); pen.lineTo(size, size); pen.fill(); }
    pen.fillStyle = "#ffe07a"; pen.beginPath(); for (let k = 0; k < 11; k++) pen.lineTo(800 + Math.cos(k / 11 * 6.283) * 92, 190 + Math.sin(k / 11 * 6.283) * 92); pen.fill();
    for (const [x, y, s] of [[210, 250, 1.1], [640, 420, 0.8]]) for (const [tone, drop] of [["#cfe6ee", 16], ["#ffffff", 0]] as const) { pen.fillStyle = tone; pen.beginPath(); for (const [px, py] of [[-130, 30], [-104, -14], [-58, -26], [-30, -74], [34, -84], [68, -40], [112, -30], [140, 30]]) pen.lineTo(x + px * s, y + (py + drop) * s); pen.fill(); }
    for (let n = 0; n < 2; n++) { pen.fillStyle = (season === "winter" ? ["#a9d0e6", "#ffffff"] : season === "autumn" ? ["#d9963c", "#c0602a"] : ["#5cc08a", "#7ccf4a"])[n]; pen.beginPath(); pen.moveTo(0, size); for (let x = 0; x <= size; x += 128) pen.lineTo(x, ridge(n, x)); pen.lineTo(size, size); pen.fill(); }
  } else if (style === "painterly") {
    const skies = season === "autumn" ? ["#e79a4a", "#f2c56e", "#c86a6e", "#7f7fb0", "#5f8fbf"] : season === "winter" ? ["#8fa6cf", "#b9b3da", "#dfe6f2", "#e8c9cf", "#6f8fbe"] : ["#2f6fc2", "#5a9fdc", "#8c7fd0", "#f0b27a", "#f6dba0"], fields = season === "winter" ? ["#e8ecf6", "#b4bfe0", "#d9c7dd"] : season === "autumn" ? ["#c2592a", "#e09a34", "#7d4a72"] : ["#5e9a3e", "#c4b83c", "#2f7f86"];
    pen.fillStyle = skies[1]; pen.fillRect(0, 0, size, size); pen.lineCap = "round";
    for (let k = 0; k < 2600; k++) {
      const x = rng() * size, y = rng() * size, ground = y > ridge(0, x), t = y / size, turn = ground ? -0.1 + Math.sin(x * 0.01) * 0.4 : Math.sin(x * 0.006 + 1) * 0.7 + Math.cos(y * 0.011) * 0.6, long = rng.range(18, 58), list = ground ? fields : skies;
      pen.globalAlpha = rng.range(0.55, 0.95); pen.strokeStyle = list[Math.floor(ground ? rng() * 3 : Math.min(4, Math.max(0, t * 5.4 + rng.range(-1.2, 1.2))))]; pen.lineWidth = rng.range(8, 20);
      pen.beginPath(); pen.moveTo(x - Math.cos(turn) * long / 2, y - Math.sin(turn) * long / 2); pen.quadraticCurveTo(x + 6, y - 6, x + Math.cos(turn) * long / 2, y + Math.sin(turn) * long / 2); pen.stroke();
    }
    pen.globalAlpha = 1;
  } else {
    pen.fillStyle = "#f6f0e0"; pen.fillRect(0, 0, size, size);
    pen.fillStyle = { spring: "#e58ba0", summer: "#d1432f", autumn: "#c8641e", winter: "#8fa9bd" }[season]; pen.beginPath(); pen.arc(770, 230, 104, 0, 7); pen.fill();
    pen.strokeStyle = "#1d1a18"; pen.lineCap = "round";
    const line = (y: number, x0: number, x1: number, wide: number) => { pen.lineWidth = wide; pen.beginPath(); for (let x = x0; x <= x1; x += 14) pen.lineTo(x, y + Math.sin(x * 0.012 + y) * 4 + rng.range(-1, 1)); pen.stroke(); };
    for (let k = 0; k < 26; k++) { const x = rng.range(-60, 640), y = 60 + k * 17; if (rng() < 0.62) line(y, x, x + rng.range(90, 380), rng.range(1.5, 3.2)); }
    for (let n = 0; n < 2; n++) { pen.fillStyle = "#f6f0e0"; pen.lineWidth = 6 + n * 2; pen.beginPath(); pen.moveTo(-9, size + 9); for (let x = 0; x <= size; x += 10) pen.lineTo(x, ridge(n, x) + rng.range(-2, 2)); pen.lineTo(size + 9, size + 9); pen.fill(); pen.stroke();
      for (let x = 0; x < size; x += 13) { const fall = Math.max(0, Math.sin(x * 0.0061 + n * 2.1 + 1.2)) * 80 + rng() * 14; pen.lineWidth = 2.4; pen.beginPath(); pen.moveTo(x, ridge(n, x) + 5); pen.lineTo(x - fall * 0.5, ridge(n, x) + fall); pen.stroke(); } }
  }
  const map = new THREE.CanvasTexture(canvas); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 8;
  const half = 2.95, tall = 5.05, arch = (r: number, foot: number) => { const s = new THREE.Shape(); s.moveTo(-r, foot); s.lineTo(r, foot); s.lineTo(r, tall - half * 0.62); s.absellipse(0, tall - half * 0.62, r, r * 0.62, 0, Math.PI, false); s.lineTo(-r, foot); return s; };
  const face = new THREE.ShapeGeometry(arch(half - 0.07, -1.2), 40), at = face.attributes.position, uv = face.attributes.uv;
  for (let i = 0; i < at.count; i++) uv.setXY(i, at.getX(i) / (half * 2) + 0.5, (at.getY(i) + 0.4) / (tall + 0.4));
  const picture = new THREE.Mesh(face, new THREE.MeshStandardMaterial({ name: "screen", map, emissiveMap: map, emissive: "#ffffff", emissiveIntensity: 0.62, color: "#b0b0b0", roughness: 1 }));
  const frame = new THREE.Mesh(new THREE.ExtrudeGeometry(arch(half, -1.2), { depth: 0.09, bevelEnabled: false, curveSegments: 40 }), new THREE.MeshStandardMaterial({ name: "screen-frame", color: "#efe9da", roughness: 0.8 }));
  frame.position.z = -0.1; picture.receiveShadow = true;
  const group = new THREE.Group(); group.add(picture, frame); group.position.z = -2.6; return group;
}
const styles: ShowScene = {
  id: "styles", title: "Four styles, four seasons",
  text: "One tree, one bush, herbs and two grown climbers. A style rebuilds shapes as well as colours: storybook has no cut-out leaves at all, ink adds a drawn contour. Seasons work in every style.",
  mood: "day", ground: "none", haze: 0.004, duration: 24, camera: { position: [0.3, 9.4, 20.4], target: [0, 4.5, -0.6], fov: 32 },
  controls: [{ key: "view", label: "Compare", type: "choice", value: "styles", options: [{ value: "styles", label: "Four styles" }, { value: "seasons", label: "Four seasons" }, { value: "one", label: "One look" }] }, styleControl, seasonControl("summer"), windControl],
  async build(stage, values) {
    const view = text(values, "view"), own = look(values), breeze = new Breeze({ strength: number(values, "wind") }), scene = new THREE.Group();
    const looks: [Style, Season][] = view === "styles" ? (Object.keys(STYLES) as Style[]).map((s) => [s, own.season]) : view === "seasons" ? (Object.keys(SEASONS) as Season[]).map((s) => [own.style, s]) : [[own.style, own.season]];
    await Promise.all(looks.map(async ([style, season], i) => {
      const set = await finishes(stage, style, ["climbers", "stone", "ground", "scans", "sprays", "trees"]), wearing = { style, season, finishes: set, seed: 3 }, plot = new THREE.Group();
      // The same garden four times, mirrored so that the trees stand outside and the ruin inside.
      const side = i % 2 ? 1 : -1, back = looks.length > 1 && i < 2, walls = await Promise.all([place(stage, { key: "shrine.kit.pillar-broken", at: [-side * 0.95, 0, -0.55], turn: 0.5, scale: 1.12 }), place(stage, { key: "shrine.kit.fallen-blocks", at: [-side * 0.2, 0, 0.95], turn: 0.5, scale: 0.8 })]);
      const host = new Host(walls, { sun: SUN }), vines = [climb(host, `island${side}`, { species: "ivy", near: [-side * 0.8, 0, -0.1], radius: 0.9, roots: 2, vigour: 0.62 }, 4), climb(host, `island${side}`, { species: "creeper", near: [0, 0, 1.2], radius: 0.9, roots: 1, vigour: 0.4 }, 9)];
      plot.add(...walls.map((w) => wear(w, wearing)), climbers(vines, breeze, wearing), wear(wrap(coat(host, "moss", { amount: 0.4, floor: 0, detail: 0.08 })), wearing));
      if (SEASONS[season].snow) plot.add(wear(wrap(coat(host, "snow", { amount: 0.95 })), wearing));
      const winter = SEASONS[season].snow > 0 && style !== "ink", { land, earth } = island(2.85, back ? 6 : 2.4, (x, z) => 0.03 - Math.max(0, Math.hypot(x, z) - 2.5) * 0.12 + Math.sin(x * 2) * 0.02, winter ? "vegetation-snow" : style === "ink" ? "vegetation-soil" : "vegetation-ground", winter || style === "ink" ? [0.97, 0.98, 1] : season === "autumn" ? [0.86, 0.72, 0.42] : [0.66, 0.78, 0.44]), keys = stage.kit.pieces.map((p) => p.key);
      plot.add(wear(land, wearing), wear(earth, wearing));
      const grown = new Host([land, ...walls], { sun: SUN }), patches = [1, 2, 3].map((n) => breeze.attach(sward({ seed: n, season, style, size: 0.95, blades: 220, height: 0.24 }), grassWind(0.24), 0.5));
      plot.add(carpet(grown, patches, { seed: 4, spacing: 0.62, area: [-2.6, -2.6, 2.6, 2.6], lush: (x, z, y) => (Math.hypot(x, z) > 2.45 || y > 0.12 ? 0 : 0.95) }));
      const plan = plant(grown, { seed: 6, members: community(keys, (r) => ["Ferns", "Dandelions and dock"].includes(r.title)), area: [-2.5, -2.5, 2.5, 2.5], density: 0.5, moisture: 0.12, water: -1, keepOut: (x, z, y) => y > 0.3 || Math.hypot(x, z) > 2.5 });
      const set2 = [["tree.plum", side * 0.8, -0.8, 0.4, style === "storybook" ? 0.7 : 0.8], ["bush.hawthorn-1", side * 1.85, 0.9, 0, 0.52], ["greyhaven-meadow.kit.flowers-mixed", -side * 1.15, 1.3, 0.3, 0.95], ["greyhaven-meadow.kit.flowers-mixed", side * 0.35, 1.75, 2.1, 0.8]].map(([key, x, z, turn, scale]) => ({ member: 0, key: String(key), position: [Number(x), 0.02, Number(z)] as [number, number, number], normal: [0, 1, 0] as [number, number, number], turn: Number(turn), scale: Number(scale), suits: 1 }));
      const from = await prototypes(stage, [...plan, ...set2].map((p) => p.key), breeze, wearing);
      plot.add(instances([...plan, ...set2], from));
      if (SEASONS[season].litter && style !== "storybook") plot.add(wear(wrap(litter(new Host(land, { sun: SUN }), { count: SEASONS[season].litter * 7, seed: 2 })), { ...wearing, season: "summer" }));
      // Two by two as on a stage, the back row a terrace higher.
      plot.add(screen(style, season));
      if (looks.length === 1) { plot.scale.setScalar(1.75); plot.position.y = 1.2; } else { plot.position.set(side * 3.02, back ? 6 : 0.35, back ? -3.35 : 2.6); plot.add(sign(view === "seasons" ? season : STYLES[style].title, side)); }
      scene.add(plot);
    }));
    // A meadow under everything, so that the light is that of a garden and not of a hall.
    const around = SEASONS[own.season].snow > 0 && view !== "seasons" ? "vegetation-snow" : "vegetation-ground", field = ground(160, (x, z) => -1.7 + smooth(12, 60, Math.hypot(x, z)) * (2.2 + 1.4 * Math.sin(Math.atan2(z, x) * 5)), { segments: 90, gather: 0.5, tile: 2.6, round: true, material: around, tint: () => (around === "vegetation-snow" ? [1, 1, 1] : [0.62, 0.74, 0.42]) });
    const plainly = { style: "natural" as const, season: view === "seasons" ? "summer" as const : own.season, finishes: await finishes(stage, "natural", ["ground", "sprays", "trees"]), seed: 1 }, land = new Host(field.mesh, { sun: SUN }), edge: Plant[] = [];
    // A wood closes the view, so that the painted skies stand out before it.
    for (let i = 0; i < 26; i++) { const a = -Math.PI / 2 + (i / 25 - 0.5) * 2.5, r = 17 + hash(i, 3) * 9 + (i % 2) * 7, x = Math.cos(a) * r, z = Math.sin(a) * r; edge.push({ member: 0, key: `tree.${["oak", "beech", "alder", "oak-2", "birch", "beech-2"][Math.floor(hash(i, 8) * 6)]}`, position: [x, (land.cast(new THREE.Vector3(x, 50, z), new THREE.Vector3(0, -1, 0), 100)?.point.y ?? -1.7) - 0.1, z], normal: [0, 1, 0], turn: hash(i, 5) * 6.3, scale: 0.85 + hash(i, 6) * 0.35, suits: 1 }); }
    scene.add(wear(field.mesh, { ...plainly, season: "summer" }), instances(edge, await prototypes(stage, edge.map((p) => p.key), breeze, plainly, "lod1")));
    return { object: scene, sample: (time) => breeze.sample(time), set: (v) => breeze.set({ strength: number(v, "wind") }), facts: () => ({ "Above, then below": looks.map(([style, season]) => (view === "seasons" ? season : STYLES[style].title)).join(", "), ...(view === "one" ? { About: STYLES[own.style].note } : {}) }), dispose: () => dispose(scene, breeze) };
  },
};

const wind: ShowScene = {
  id: "wind", title: "One wind for everything",
  text: "Gust fronts cross the meadow and reach tree, grass and curtain in turn. Roots and attached stems stay where they hold. The motion is the foliage wind of render-engine, so a game sees what you see here.",
  mood: "day", duration: 40, start: 4, haze: 0.011, ground: "none", camera: { position: [-6.2, 1.9, 10.4], target: [0.5, 2, -0.6], fov: 40 },
  controls: [
    { key: "strength", label: "Strength", type: "range", min: 0, max: 1.6, step: 0.05, value: 0.8, live: true }, { key: "gusts", label: "Gusts", type: "range", min: 0, max: 2, step: 0.1, value: 1.2, live: true }, { key: "spacing", label: "Between gusts", type: "range", min: 6, max: 40, step: 1, value: 14, unit: " m", live: true }, { key: "from", label: "Blows towards", type: "range", min: 0, max: 360, step: 5, value: 20, unit: "°", live: true },
    { key: "weights", label: "Show the wind weights", type: "toggle", value: false },
  ],
  async build(stage, values) {
    const breeze = new Breeze(), wearing = { style: "natural" as const, season: "summer" as Season, finishes: await finishes(stage, "natural", ["climbers", "stone", "ground", "scans", "sprays", "trees"]), seed: 1 }, scene = new THREE.Group();
    const stones = await Promise.all([place(stage, { key: "shrine.kit.arch", at: [3.4, 0, -1.4], turn: -0.5 }), place(stage, { key: "shrine.kit.pillar-broken", at: [0.7, 0, 0.6], turn: 0.4 })]), host = new Host(stones, { sun: SUN });
    const vines = [climb(host, "wind", { species: "curtain", near: [3.4, 3.8, -1.2], radius: 2.6, roots: 4, from: "crown", vigour: 1 }, 7), climb(host, "wind", { species: "ivy", near: [0.7, 0, 1], radius: 0.9, roots: 1, vigour: 0.7 }, 3)];
    scene.add(...stones.map((s) => wear(s, wearing)), climbers(vines, breeze, wearing));
    const field = await glade(stage, breeze, wearing, { open: 12, seed: 6, focus: [-1.5, 4], gap: 2.1, height: (x, z) => 0.1 + Math.sin(x * 0.35) * Math.cos(z * 0.3) * 0.16 }), all = new Host([field.land.mesh, ...stones], { sun: SUN }), keys = stage.kit.pieces.map((p) => p.key);
    scene.add(field.group);
    const members = community(keys, (r) => ["Meadow flowers", "Tall grass"].includes(r.title)).map((m) => ({ ...m, density: m.density * (m.title === "Tall grass" ? 2.4 : 1.3), moisture: [-1, 0, 1, 2] as [number, number, number, number], light: [0.1, 0.3, 2, 3] as [number, number, number, number], patch: m.title === "Meadow flowers" ? 5 : undefined }));
    const plan = plant(all, { seed: 12, members, area: [-9, -8, 9, 8], water: -1, keepOut: (x, z, y) => y > 0.5 }), trees = [["tree.birch", -3.6, -4.2, 0.3, 0.66], ["tree.birch-3", -1.7, -6, 1.3, 0.6], ["tree.oak-young", 8.4, -5, 0.8, 0.95]].map(([key, x, z, turn, scale]) => ({ member: 0, key: String(key), position: [Number(x), 0, Number(z)] as [number, number, number], normal: [0, 1, 0] as [number, number, number], turn: Number(turn), scale: Number(scale), suits: 1 }));
    scene.add(await stand(stage, [...plan, ...trees], [-6.2, 0, 10.4], breeze, wearing, 0.8));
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

const eye = [6, 6, 19.5] as const, turnSky = 34;
const planting: ShowScene = {
  id: "planting", title: "Who grows where",
  text: "Every species looks for the slope, light and moisture it likes and keeps its distance. Trees settle first and shade the rest. Raise the moisture and the reeds climb the bank, or lay a map over the ground to see what the plants see.",
  mood: "day", duration: 24, haze: 0.009, turnSky, ground: "none", camera: { position: [...eye], target: [-1.2, 1.4, -1], fov: 40 },
  controls: [{ key: "moisture", label: "Moisture", type: "range", min: -1, max: 1, step: 0.1, value: 0 }, { key: "light", label: "Light", type: "range", min: -1, max: 1, step: 0.1, value: 0 }, { key: "density", label: "Density", type: "range", min: 0.2, max: 1.4, step: 0.1, value: 1 }, seasonControl("summer"), { key: "map", label: "Lay over the ground", type: "choice", value: "none", options: [{ value: "none", label: "Nothing" }, { value: "moisture", label: "Moisture" }, { value: "light", label: "Light" }, { value: "slope", label: "Slope" }] }, { key: "seed", label: "Seed", type: "seed", value: 3 }],
  async build(stage, values) {
    const seed = number(values, "seed"), season = text(values, "season") as Season, map = text(values, "map"), breeze = new Breeze({ strength: 0.35 }), wearing = { style: "natural" as const, season, finishes: await finishes(stage, "natural", ["climbers", "ground", "scans", "sprays", "trees"]) }, scene = new THREE.Group();
    const height = valley(seed), land = floor(130, season, "natural", height, undefined, 0.66), host = new Host(land.mesh, { sun: SUN.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), THREE.MathUtils.degToRad(turnSky)) }), members = community(stage.kit.pieces.map((p) => p.key)), conditions = { seed: seed + 2, moisture: number(values, "moisture"), light: number(values, "light"), water: 0 };
    const plan = plant(host, { ...conditions, members, area: [-15.5, -15.5, 15.5, 15.5], density: number(values, "density"), keepOut: (x, z) => Math.hypot(x, z) > 16.6 });
    // Beyond the planted middle the same rules go on with trees only, in their light levels.
    const outside = community(stage.kit.pieces.map((p) => p.key), (r) => ["Oak", "Beech", "Birch", "Alder", "Hazel"].includes(r.title)), wood = plant(host, { ...conditions, seed: seed + 9, members: outside, area: [-46, -46, 46, 34], density: 0.65, keepOut: (x, z) => Math.hypot(x, z) < 17 || (z > 8 && Math.abs(x - eye[0]) < 16) });
    if (map !== "none") { // One colour from pale to strong, by what the ground offers.
      const { position } = land.mesh.geometry.attributes, colour = new Float32Array(position.count * 3), low = new THREE.Color("#efe6cf"), high = new THREE.Color({ moisture: "#1f6f9f", light: "#e0a21c", slope: "#a6402c" }[map]), c = new THREE.Color();
      for (let i = 0; i < position.count; i++) { const site = survey(host, position.getX(i), position.getZ(i), conditions), v = !site ? 0 : map === "slope" ? Math.min(1, Math.acos(site.normal.y) / 0.8) : site[map as "light" | "moisture"]; c.lerpColors(low, high, v).toArray(colour, i * 3); }
      land.mesh.geometry.setAttribute("color", new THREE.BufferAttribute(colour, 3));
      (land.mesh.material as THREE.MeshStandardMaterial).name = "map";
    }
    scene.add(wear(land.mesh, wearing));
    const water = new THREE.Mesh(new THREE.CircleGeometry(64, 96).rotateX(-Math.PI / 2), new THREE.MeshPhysicalMaterial({ name: "water", color: season === "winter" ? "#93a9b4" : "#1d2f2a", roughness: season === "winter" ? 0.35 : 0.04, metalness: 0, transparent: true, opacity: season === "winter" ? 0.95 : 0.82 }));
    water.receiveShadow = true;
    const open = plan.filter((p) => !(/^tree\./.test(p.key) && Math.hypot(p.position[0] - eye[0], p.position[2] - eye[2]) < 15));
    scene.add(water, await stand(stage, open, eye, breeze, wearing, 1.4), instances(wood, await prototypes(stage, wood.map((p) => p.key), breeze, wearing, "lod1")));
    if (map === "none") { // Grass is as high as the place allows: thin on dry slopes, tall by the water.
      const lush = (x: number, z: number, y: number) => { if (y < 0.04 || Math.hypot(x, z) > 25) return 0; const site = survey(host, x, z, conditions); return site ? (0.62 + 0.38 * Math.min(1, site.moisture * 2)) * (0.68 + 0.32 * site.light) * (site.normal.y < 0.8 ? 0.8 : 1) : 0; }, close = (x: number, z: number) => Math.hypot(x + 1, z - 6) < 11.5;
      const fine = [4, 5, 6].map((n) => breeze.attach(sward({ seed: n, season, size: 1.7, blades: 640, joints: 1, breadth: 1.7, height: 0.4 }), grassWind(0.36), 0.5)), broad = [7, 8].map((n) => breeze.attach(sward({ seed: n, season, size: 2.3, blades: 210, joints: 1, breadth: 2.8, height: 0.4 }), grassWind(0.36), 0.5));
      scene.add(carpet(host, fine, { seed, spacing: 1.02, area: [-12.5, -5.5, 10.5, 17.5], lush: (x, z, y) => (close(x, z) ? lush(x, z, y) : 0) }), carpet(host, broad, { seed: seed + 1, spacing: 1.45, area: [-25, -25, 25, 17], lush: (x, z, y) => (close(x, z) ? 0 : lush(x, z, y)) }));
    }
    const counts = [...Map.groupBy(plan, (p) => members[p.member].title)].sort((a, b) => b[1].length - a[1].length).slice(0, 7);
    return { object: scene, sample: (time) => breeze.sample(time), facts: () => ({ Plants: plan.length, ...Object.fromEntries(counts.map(([title, list]) => [title, list.length])) }), dispose: () => dispose(scene, breeze) };
  },
};

const settle: ShowScene = {
  id: "settle", title: "Moss, snow and leaves",
  text: "Moss looks for damp, shaded and level places, snow for open sky, leaves for a ledge to lie on. Turn the sun and watch the moss move to the other side.",
  mood: "day", haze: 0.015, ground: "none", camera: { position: [2.2, 1.9, 6.6], target: [0.15, 1.1, 0], fov: 37 },
  controls: [{ key: "moss", label: "Moss", type: "range", min: 0, max: 1, step: 0.05, value: 0.6 }, { key: "snow", label: "Snow", type: "range", min: 0, max: 1, step: 0.05, value: 0 }, { key: "leaves", label: "Fallen leaves", type: "range", min: 0, max: 400, step: 20, value: 160 }, { key: "sun", label: "Sun from", type: "range", min: 0, max: 360, step: 10, value: 40, unit: "°" }, styleControl, { key: "seed", label: "Seed", type: "seed", value: 2 }],
  async build(stage, values) {
    const style = text(values, "style") as Style, seed = number(values, "seed"), a = THREE.MathUtils.degToRad(number(values, "sun")), sun = new THREE.Vector3(Math.cos(a), 0.9, Math.sin(a)), wearing = { style, season: "summer" as Season, finishes: await finishes(stage, style, ["climbers", "stone", "scans", "ground", "sprays", "trees"]) }, scene = new THREE.Group();
    const parts = await Promise.all(([{ key: "monuments.kit.statue", at: [-0.9, 0, -0.9], turn: 0.25 }, { key: "limestone-rocks.kit.block-2", at: [1.15, 0, -0.5], turn: 0.4, scale: 0.8 }, { key: "monuments.kit.urn", at: [2.65, 0, -1.1], turn: 0.4, scale: 0.9 }, { key: "shrine.kit.fallen-blocks", at: [-2.3, 0, 0.9], turn: 1.1, scale: 0.9 }, { key: "scan.stump-1", at: [0.35, 0, 1.35], turn: 0.7, scale: 0.8 }, { key: "greyhaven-deadwood.kit.log-hollow", at: [2.5, 0, 1.1], turn: 1.9, scale: 0.7 }] as const).map((p) => place(stage, { ...p, at: [...p.at] })));
    const host = new Host(parts, { sun }), counts: Record<string, string> = {};
    const breeze = new Breeze({ strength: 0.2 }), look2 = { ...wearing, season: (number(values, "snow") > 0.5 ? "winter" : "summer") as Season };
    scene.add(...parts.map((p) => wear(p, wearing)), (await glade(stage, breeze, look2, { open: 7, seed: 21, focus: [0.8, 3] })).group);
    for (const kind of ["moss", "snow"] as const) { const amount = number(values, kind); if (!amount) continue; const shell = coat(host, kind, { amount, seed, floor: 0, detail: 0.075 }); counts[kind === "moss" ? "Moss, triangles" : "Snow, triangles"] = (shell.geometry.index!.count / 3).toLocaleString("en"); if (shell.geometry.index!.count) scene.add(wear(wrap(shell), wearing)); }
    const count = number(values, "leaves");
    if (count) scene.add(wear(wrap(litter(host, { count, seed })), wearing));
    return { object: scene, sample: (time) => breeze.sample(time), facts: () => counts, dispose: () => dispose(scene, breeze) };
  },
};

const house: ShowScene = {
  id: "house", title: "A house and its climbers",
  text: "The same three plants through the year: wisteria flowers along the eaves, ivy keeps the damp corner, creeper turns scarlet on the chimney. Windows stay clear only where a gardener would cut, so cut with the growth slider.",
  mood: "day", duration: 24, haze: 0.011, ground: "none", camera: { position: [9.4, 2.5, 11.6], target: [0.4, 2.35, 0.6], fov: 34 },
  controls: [seasonControl("spring"), { key: "age", label: "Growth", type: "range", min: 0.1, max: 1, step: 0.05, value: 1 }, { key: "moss", label: "Moss on the roof", type: "range", min: 0, max: 1, step: 0.05, value: 0.45 }, { key: "seed", label: "Seed", type: "seed", value: 1 }, windControl],
  async build(stage, values) {
    const season = text(values, "season") as Season, seed = number(values, "seed"), age = number(values, "age"), breeze = new Breeze({ strength: number(values, "wind") }), [set, parts] = await Promise.all([finishes(stage, "natural", ["climbers", "ground", "scans", "sprays", "trees"]), Promise.all(HOUSE.stones.map((s) => place(stage, s)))]);
    const wearing = { style: "natural" as const, season, finishes: set, seed }, host = new Host(parts, { sun: SUN }), list = HOUSE.plants.map((p, i) => climb(host, "house", p, seed * 17 + i)), scene = new THREE.Group();
    scene.add(...parts.map((p) => wear(p, wearing)), climbers(list, breeze, { ...wearing, age }));
    const roof = new THREE.Box3(new THREE.Vector3(-5, 3.2, -4), new THREE.Vector3(5, 7, 4)), foot = new THREE.Box3(new THREE.Vector3(-5, -1, -4), new THREE.Vector3(6, 0.55, 4)), amount = number(values, "moss");
    if (amount) for (const [within, k] of [[roof, 0.92], [foot, 0.85]] as const) { const shell = coat(host, "moss", { amount: amount * k, floor: 0, seed, within, detail: 0.19 }); if (shell.geometry.index!.count) scene.add(wear(wrap(shell), wearing)); }
    if (SEASONS[season].snow) scene.add(wear(wrap(coat(host, "snow", { amount: 1, seed, detail: 0.17 })), wearing));
    const inside = (x: number, z: number) => Math.abs(x) < 4.15 && Math.abs(z) < 3.2, way = (x: number, z: number) => (z > 2.6 ? Math.max(0, 1 - (Math.abs(x + 0.4 - Math.sin((z - 3) * 0.35) * 1.4) / 0.85) ** 2) : 0);
    const garden = await glade(stage, breeze, wearing, { open: 12.5, grass: 15.5, seed: 31, way, keepOut: inside, focus: [3.2, 5.6], gap: 0.95 }), all = new Host([garden.land.mesh, ...parts], { sun: SUN }), keys = stage.kit.pieces.map((p) => p.key);
    scene.add(garden.group);
    const members = community(keys, (r) => ["Ferns", "Nettles", "Dandelions and dock", "Meadow flowers"].includes(r.title)).map((m) => ({ ...m, density: m.density * (m.title === "Meadow flowers" ? 0.9 : 0.4) }));
    const plan = plant(all, { seed: seed + 7, members, area: [-8, -5, 10, 9.5], water: -1, moisture: 0.1, keepOut: (x, z, y) => y > 0.4 || inside(x, z) || way(x, z) > 0.3 });
    const back = ([["tree.apple", -6.6, 1.2, 0.5, 0.85], ["tree.pear", 8.2, -4.2, 1, 0.8]] as const).map(([key, x, z, turn, scale]) => ({ member: 0, key, position: [x, garden.height(x, z) - 0.03, z] as [number, number, number], normal: [0, 1, 0] as [number, number, number], turn, scale, suits: 1 }));
    scene.add(await stand(stage, [...plan, ...back], [9.4, 0, 11.6], breeze, wearing));
    const fallen = SEASONS[season].litter;
    if (fallen) scene.add(wear(wrap(litter(all, { count: fallen * 70, seed, within: new THREE.Box3(new THREE.Vector3(-8, -1, -4), new THREE.Vector3(10, 6, 9)) })), { ...wearing, season: "summer" }));
    return { object: scene, sample: (time) => breeze.sample(time), set: (v) => breeze.set({ strength: number(v, "wind") }), facts: () => ({ Climbers: list.map((c) => c.species.title).join(", "), Leaves: list.reduce((n, c) => n + c.leaves.filter((l) => l.born < age).length, 0).toLocaleString("en") }), dispose: () => dispose(scene, breeze) };
  },
};

export const scenes = [ruin, house, growth, styles, wind, planting, settle];
