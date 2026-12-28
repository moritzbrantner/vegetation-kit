// What the scenes have in common: loading, dressing, one breeze.
import type { Control, Stage, Values } from "@moritzbrantner/asset-kit-core/stage";
import * as THREE from "three";
import { Breeze, carpet, type Climber, climberWind, dress, type DressOptions, dressClimber, findRoots, Finishes, type FoliageWind, grassWind, ground, grow, Host, instances, type Plant, loadFinishes, type Placed, type Planted, SPECIES, type Season, SEASONS, type Style, STYLES, sward, treeWind, windWeights } from "../src/index.ts";

/** Where the sun of the daylight sky stands, so growth and moss agree with the picture. */
export const SUN = new THREE.Vector3(0.556, 0.74, 0.379).normalize();
const sets = new WeakMap<Stage, Map<string, Promise<Finishes>>>();
/** Texture sets are large, so each is loaded once and only when a scene needs it. */
export async function finishes(stage: Stage, style: Style, groups: string[]) {
  let made = sets.get(stage);
  if (!made) sets.set(stage, made = new Map());
  const id = `${style}/${groups}`;
  if (!made.has(id)) made.set(id, loadFinishes([style], groups, async (key) => {
    const piece = stage.kit.pieces.find((p) => p.key === key);
    if (!piece) return undefined;
    const { scene } = await stage.load(key);
    scene.traverse((o) => { const m = (o as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined; for (const map of [m?.map, m?.normalMap, m?.roughnessMap]) if (map) map.anisotropy = 8; });
    return { scene, data: piece.data };
  }));
  return made.get(id)!;
}
export async function place(stage: Stage, { key, at, turn = 0, tilt = [0, 0], scale = 1 }: Placed) {
  const { scene } = await stage.load(key), group = new THREE.Group();
  group.name = key; group.add(scene);
  group.position.fromArray(at); group.rotation.set(tilt[0], turn, tilt[1], "YXZ"); group.scale.setScalar(scale);
  group.updateMatrixWorld(true);
  return group;
}
/** A dressed copy that stands where the original stands. */
export function wear(object: THREE.Object3D, options: DressOptions) {
  object.updateMatrixWorld(true);
  const made = dress(object, { ...options, key: options.key ?? object.name });
  made.applyMatrix4(object.matrixWorld);
  return made;
}
const grown = new Map<string, Climber>();
/** Growing takes a moment, wearing another season does not. */
export function climb(host: Host, id: string, plan: Planted, seed: number, age = 1): Climber {
  const key = `${id}/${JSON.stringify(plan)}/${seed}/${age}`;
  let climber = grown.get(key);
  if (!climber) {
    if (grown.size > 24) grown.clear();
    grown.set(key, climber = grow(host, { species: plan.species, seed, age, vigour: plan.vigour, floor: 0.02, roots: findRoots(host, plan.from ?? (SPECIES[plan.species].climb >= 0 ? "foot" : "crown"), plan.roots, seed, { near: new THREE.Vector3(...plan.near), radius: plan.radius, floor: 0.02 }) }));
  }
  return climber;
}
export function climbers(list: Climber[], breeze: Breeze, options: DressOptions & { age?: number }) {
  const group = new THREE.Group();
  for (const climber of list) group.add(breeze.attach(dressClimber(climber, { ...options, level: options.style === "ink" ? 1 : 0 }), climberWind(4), options.style === "natural" ? 0.55 : 0.35));
  return group;
}
/** Wind for a shipped plant by its size. Trees bring their own weights, small plants get them here. */
export function windOf(key: string, object: THREE.Object3D): FoliageWind | undefined {
  const box = new THREE.Box3().setFromObject(object), height = box.max.y - Math.max(0, box.min.y);
  if (/deadwood|stump|roots|stones|boulder|pebbles|needle|litter|dead-oak|pine-dead/.test(key)) return undefined;
  const small = height < 1.3;
  windWeights(object, { height, stiffness: small ? 1.6 : 2 });
  return small ? grassWind(height) : height < 3 ? { ...treeWind(height), branch: 0.02, flutter: 0.012 } : treeWind(height);
}
/** Load, dress and set moving one plant, once per key. */
export async function prototypes(stage: Stage, keys: Iterable<string>, breeze: Breeze, options: DressOptions, level = "lod0") {
  const made = new Map<string, THREE.Object3D>();
  await Promise.all([...new Set(keys)].map(async (key) => {
    // Solid crowns are gathered from boughs, which are fewer and lie in the same places.
    const levels = stage.kit.pieces.find((p) => p.key === key)?.files.map((f) => f.level) ?? [], wanted = options.style === "storybook" && /^(tree|bush)\./.test(key) ? "lod1" : level, { scene } = await stage.load(key, levels.includes(wanted) ? wanted : "lod0"), wind = windOf(key, scene), dressed = dress(scene, { ...options, key, coarse: level !== "lod0" });
    made.set(key, wind ? breeze.attach(dressed, wind, options.style === "natural" ? 0.6 : 0.35) : dressed);
  }));
  return (key: string) => made.get(key)!;
}
/** Plants of a plan: whole ones near the camera, light levels farther away. Whole boughs are for trees in the distance only. */
export async function stand(stage: Stage, plan: Plant[], eye: readonly number[], breeze: Breeze, options: DressOptions, reach = 1) {
  const group = new THREE.Group(), levelOf = (p: Plant) => { const away = Math.hypot(p.position[0] - eye[0], p.position[2] - eye[2]) / reach, tree = /^tree/.test(p.key); return away < (tree ? 24 : /^bush/.test(p.key) ? 16 : 7) ? "lod0" : tree && away > 50 ? "lod2" : "lod1"; };
  await Promise.all(["lod0", "lod1", "lod2"].map(async (level) => { const part = plan.filter((p) => levelOf(p) === level); if (part.length) group.add(instances(part, await prototypes(stage, part.map((p) => p.key), breeze, options, level))); }));
  return group;
}
export const styleControl: Control = { key: "style", label: "Style", type: "choice", value: "natural", options: (Object.keys(STYLES) as Style[]).map((value) => ({ value, label: STYLES[value].title })) };
export const seasonControl = (value: Season): Control => ({ key: "season", label: "Season", type: "choice", value, options: ["spring", "summer", "autumn", "winter"].map((v) => ({ value: v, label: v[0].toUpperCase() + v.slice(1) })) });
export const windControl: Control = { key: "wind", label: "Wind", type: "range", min: 0, max: 1.5, step: 0.05, value: 0.35, live: true };
export const look = (values: Values) => ({ style: values.style as Style, season: values.season as Season });
export function dispose(object: THREE.Object3D, breeze?: Breeze) {
  object.traverse((o) => { const mesh = o as THREE.InstancedMesh; if (mesh.isMesh) mesh.geometry.dispose(); if (mesh.isInstancedMesh) mesh.dispose(); });
  breeze?.dispose();
}
/** Paper for ink, plain ground for the rest. */
export const groundTint = (style: Style, season: Season) => (style === "ink" ? "#f3ead6" : season === "winter" ? "#ffffff" : "#ffffff");
export { flag, number, text } from "@moritzbrantner/asset-kit-core/stage";

const hash = (x: number, z: number) => { const v = Math.sin(x * 12.9898 + z * 78.233) * 43758.5453; return v - Math.floor(v); };
const smooth = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
export type Glade = { size?: number; /** Radius that stays open. */ open?: number; height?(x: number, z: number): number; /** 1 where feet have worn the grass away. */ way?(x: number, z: number): number; /** How far the grass goes, and the point around which it is finest. */ grass?: number; focus?: [number, number]; /** Where nothing may grow, for example inside a house. */ keepOut?(x: number, z: number): boolean; seed?: number; /** Which way the wood leaves a gap: the camera. */ gap?: number };
/** Land for a scene: earth that rises to a rim, trees and thickets that close the view, and grass in the middle. */
export async function glade(stage: Stage, breeze: Breeze, options: DressOptions & { style: Style; season: Season }, glade: Glade = {}) {
  const { size = 90, open = 11, way = () => 0, grass = open + 6, focus = [0, 4], keepOut, seed = 1, gap = Math.PI / 2 } = glade, { style, season } = options, winter = SEASONS[season].snow > 0 && style !== "ink", own = glade.height ?? (() => 0);
  const height = (x: number, z: number) => { const r = Math.hypot(x, z); return own(x, z) + smooth(open, open + 26, r) * (1.9 + 1.5 * Math.sin(Math.atan2(z, x) * 3 + seed)) + smooth(open - 2, open + 4, r) * Math.sin(x * 0.31 + seed) * Math.cos(z * 0.27) * 0.45; };
  const land = ground(size, height, {
    segments: 190, gather: 0.62, tile: 2.4, round: true, material: winter ? "vegetation-snow" : style === "ink" ? "vegetation-soil" : "vegetation-ground",
    tint: (x, z, _y, steep) => {
      const tread = way(x, z), patch = 0.8 + 0.34 * hash(Math.round(x * 1.3), Math.round(z * 1.3)) * 0.4 + 0.14 * Math.sin(x * 0.5 + 1.7) * Math.sin(z * 0.43), k = patch * (1 - Math.min(0.3, steep * 0.35));
      if (winter) return [k * 0.98, k, k * 1.03];
      if (style === "ink") return [k, k, k];
      const bare: [number, number, number] = [0.98, 0.84, 0.68], green: [number, number, number] = season === "autumn" ? [0.86, 0.72, 0.42] : [0.62, 0.74, 0.42];
      return [0, 1, 2].map((i) => k * (green[i] * (1 - tread) + bare[i] * tread)) as [number, number, number];
    },
  });
  const host = new Host(land.mesh, { sun: SUN }), group = new THREE.Group();
  group.add(wear(land.mesh, options));
  // The wood stands in two rows. It opens towards the camera, and far trees use their light levels.
  const woods = ["oak", "beech", "birch", "oak-2", "beech-2", "alder", "birch-3", "oak"], thickets = ["hazel-1", "hawthorn-1", "elder-1", "holly-1", "bramble-1", "hazel-2", "hawthorn-2", "bramble-2"], rows: { level: string; list: Plant[] }[] = [{ level: "lod0", list: [] }, { level: "lod1", list: [] }], put = (row: number, key: string, a: number, r: number, scale: number) => {
    const x = Math.cos(a) * r, z = Math.sin(a) * r;
    rows[row].list.push({ member: 0, key, position: [x, height(x, z) - 0.12, z], normal: [0, 1, 0], turn: hash(a, r) * 6.3, scale, suits: 1 });
  };
  const free = (a: number, width: number) => Math.abs(Math.atan2(Math.sin(a - gap), Math.cos(a - gap))) > width;
  for (let i = 0; i < 17; i++) { const a = (i / 17) * Math.PI * 2 + hash(i, seed) * 0.22; if (free(a, 0.95)) put(0, `tree.${woods[Math.floor(hash(i, seed + 3) * woods.length)]}`, a, open + 2.5 + hash(seed, i) * 4.5, 0.62 + hash(i, 7) * 0.24); }
  for (let i = 0; i < 40; i++) { const a = (i / 40) * Math.PI * 2 + hash(i, seed + 9) * 0.12; if (free(a, 0.7)) put(1, `tree.${woods[Math.floor(hash(i, seed + 5) * woods.length)]}`, a, open + 10 + hash(seed + 2, i) * 11, 0.75 + hash(i, 11) * 0.3); }
  for (let i = 0; i < 30; i++) { const a = (i / 30) * Math.PI * 2 + hash(i, seed + 13) * 0.2; if (free(a, 0.85)) put(0, `bush.${thickets[Math.floor(hash(i, seed + 15) * thickets.length)]}`, a, open + 0.4 + hash(seed + 5, i) * 7, 0.7 + hash(i, 17) * 0.55); }
  for (const { level, list } of rows) group.add(instances(list, await prototypes(stage, list.map((p) => p.key), breeze, options, level)));
  if (!(style === "ink" && winter)) {
    const near = 7.6, lush = (x: number, z: number) => (keepOut?.(x, z) ? 0 : (1 - smooth(0.12, 0.6, way(x, z))) * (1 - smooth(grass - 3, grass, Math.hypot(x, z))) * (winter ? 0.75 : 1)), from = (x: number, z: number) => Math.hypot(x - focus[0], z - focus[1]);
    const fine = [1, 2, 3].map((n) => breeze.attach(sward({ seed: n, season, style, blades: 270, joints: 2 }), grassWind(0.3), 0.5)), broad = [4, 5].map((n) => breeze.attach(sward({ seed: n, season, style, size: 1.7, blades: 170, joints: 2, breadth: 1.9 }), grassWind(0.3), 0.5));
    group.add(carpet(host, fine, { seed, spacing: 0.92, area: [focus[0] - near, focus[1] - near, focus[0] + near, focus[1] + near], lush: (x, z) => (from(x, z) < near ? lush(x, z) : 0) }));
    group.add(carpet(host, broad, { seed: seed + 1, spacing: 1.3, area: [-grass, -grass, grass, grass], lush: (x, z) => (from(x, z) > near - 0.4 ? lush(x, z) : 0) }));
  }
  return { group, host, land, height };
}
