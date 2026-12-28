// What the scenes have in common: loading, dressing, one breeze.
import type { Control, Stage, Values } from "@moritzbrantner/asset-kit-core/stage";
import * as THREE from "three";
import { Breeze, type Climber, climberWind, dress, type DressOptions, dressClimber, findRoots, Finishes, type FoliageWind, grassWind, grow, Host, loadFinishes, type Placed, type Planted, SPECIES, type Season, type Style, STYLES, treeWind, windWeights } from "../src/index.ts";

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
  for (const climber of list) group.add(breeze.attach(dressClimber(climber, options), climberWind(4), options.style === "natural" ? 0.55 : 0.35));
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
export async function prototypes(stage: Stage, keys: Iterable<string>, breeze: Breeze, options: DressOptions) {
  const made = new Map<string, THREE.Object3D>();
  await Promise.all([...new Set(keys)].map(async (key) => {
    const { scene } = await stage.load(key), wind = windOf(key, scene), dressed = dress(scene, { ...options, key });
    made.set(key, wind ? breeze.attach(dressed, wind, options.style === "natural" ? 0.6 : 0.35) : dressed);
  }));
  return (key: string) => made.get(key)!;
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
