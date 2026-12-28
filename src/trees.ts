// Trees with crowns of true-sized leaves on the wooden frames of asset-tooling, and where each of them comes from.
import * as THREE from "three";
import { leaves, type Twig, twigsOn } from "./crown.ts";
import { boughs } from "./far.ts";
import type { SprayName } from "./sprays.ts";
import { kindOf, unpack } from "./style.ts";
import { islands } from "./wind.ts";

export type TreePlan = { title: string; from: string; species: SprayName; family: string; /** How thick the crown is. */ fill?: number; /** Young trees carry smaller leaves: a factor on their size. */ leaf?: number };
const wood = (name: string) => `greyhaven-trees.kit.${name}`, fruit = (name: string) => `village-garden.kit.${name}`;
export const TREES: Record<string, TreePlan> = {
  oak: { title: "Oak", from: wood("oak"), species: "oak", family: "Broadleaf trees" }, "oak-2": { title: "Oak, low and wide", from: wood("oak-2"), species: "oak", family: "Broadleaf trees" }, "oak-young": { title: "Young oak", from: wood("oak-young"), species: "oak", family: "Broadleaf trees", fill: 1.75, leaf: 0.88 },
  beech: { title: "Beech", from: wood("beech"), species: "beech", family: "Broadleaf trees" }, "beech-2": { title: "Beech, narrow", from: wood("beech-2"), species: "beech", family: "Broadleaf trees" }, "beech-young": { title: "Young beech", from: wood("beech-young"), species: "beech", family: "Broadleaf trees", fill: 1.75, leaf: 0.88 },
  birch: { title: "Birch", from: wood("birch"), species: "birch", family: "Broadleaf trees", fill: 0.62 }, "birch-3": { title: "Tall birch", from: wood("birch-3"), species: "birch", family: "Broadleaf trees", fill: 0.62 }, alder: { title: "Alder", from: wood("alder"), species: "alder", family: "Broadleaf trees", fill: 1.2 },
  apple: { title: "Apple", from: fruit("apple"), species: "apple", family: "Fruit trees" }, "apple-young": { title: "Young apple", from: fruit("apple-young"), species: "apple", family: "Fruit trees" }, pear: { title: "Pear", from: fruit("pear"), species: "plum", family: "Fruit trees" }, plum: { title: "Plum", from: fruit("plum"), species: "plum", family: "Fruit trees" },
};
/** Where the crown of a shipped tree is: the middle and the two sides of each of its large leaf cards. */
function crownOf(tree: THREE.Object3D) {
  const places: { at: THREE.Vector3; across: THREE.Vector3; up: THREE.Vector3 }[] = [];
  tree.updateMatrixWorld(true);
  tree.traverse((node) => {
    const mesh = node as THREE.Mesh;
    if (!mesh.isMesh || kindOf((mesh.material as THREE.Material).name) !== "crown") return;
    const geometry = unpack(mesh.geometry).applyMatrix4(mesh.matrixWorld), { position, uv } = geometry.attributes, index = geometry.index!, own = islands(geometry), all = new Map<number, { list: number[]; first?: number }>();
    for (let i = 0; i < position.count; i++) { const card = all.get(own[i]); if (card) card.list.push(i); else all.set(own[i], { list: [i] }); }
    for (let k = 0; k < index.count; k += 3) all.get(own[index.getX(k)])!.first ??= k;
    const [a, b, c, p] = [0, 1, 2, 3].map(() => new THREE.Vector3());
    for (const { list, first } of all.values()) {
      if (first === undefined) continue;
      const [i, j, l] = [0, 1, 2].map((q) => index.getX(first + q)), du1 = uv.getX(j) - uv.getX(i), dv1 = uv.getY(j) - uv.getY(i), du2 = uv.getX(l) - uv.getX(i), dv2 = uv.getY(l) - uv.getY(i), area = du1 * dv2 - du2 * dv1;
      if (Math.abs(area) < 1e-9) continue;
      let u0 = 9, u1 = -9, v0 = 9, v1 = -9; const at = new THREE.Vector3();
      for (const v of list) { u0 = Math.min(u0, uv.getX(v)); u1 = Math.max(u1, uv.getX(v)); v0 = Math.min(v0, uv.getY(v)); v1 = Math.max(v1, uv.getY(v)); at.add(p.fromBufferAttribute(position, v)); }
      a.fromBufferAttribute(position, i); b.fromBufferAttribute(position, j).sub(a); c.fromBufferAttribute(position, l).sub(a);
      places.push({ at: at.divideScalar(list.length), across: b.clone().multiplyScalar(dv2).addScaledVector(c, -dv1).multiplyScalar((u1 - u0) / area), up: c.clone().multiplyScalar(du1).addScaledVector(b, -du2).multiplyScalar((v1 - v0) / area) });
    }
  });
  return places;
}
const LEVELS = [{ far: false, wood: 1, share: 1, size: 1 }, { far: false, wood: 0.48, share: 0.5, size: 1.24 }, { far: true, wood: 0.22, share: 0.42, size: 1 }];
/** A bough is over a metre long. On a small or thin tree a few of them would look like giant leaves, so those keep fewer twigs instead. */
const SMALL = [LEVELS[0], { far: false, wood: 0.55, share: 0.56, size: 1.2 }, { far: false, wood: 0.4, share: 0.36, size: 1.24 }];
/** One level of a tree: its frame, thinner with the distance, and a crown of twigs or boughs. */
export function tree(shipped: THREE.Object3D, name: string, level: 0 | 1 | 2 = 0): THREE.Group {
  const plan = TREES[name], height = new THREE.Box3().setFromObject(shipped).max.y, { far, wood: share, share: kept, size } = (height < 9.5 || plan.species === "birch" ? SMALL : LEVELS)[level], made = new THREE.Group(), frame = level ? boughs(shipped, share) : shipped;
  made.name = name;
  let largest: THREE.BufferGeometry | undefined;
  shipped.updateMatrixWorld(true); frame.updateMatrixWorld(true);
  shipped.traverse((o) => { const mesh = o as THREE.Mesh; if (mesh.isMesh && kindOf((mesh.material as THREE.Material).name) === "wood") { const g = unpack(mesh.geometry).applyMatrix4(mesh.matrixWorld); if (!largest || g.index!.count > largest.index!.count) largest = g; } });
  frame.traverse((o) => { const mesh = o as THREE.Mesh; if (!mesh.isMesh || kindOf((mesh.material as THREE.Material).name) === "crown") return; const part = new THREE.Mesh(unpack(mesh.geometry).applyMatrix4(mesh.matrixWorld), mesh.material); part.name = mesh.name || "wood"; made.add(part); });
  const twigs: Twig[] = twigsOn(largest!, crownOf(shipped), plan.species, { seed: name, fill: plan.fill, far, size: plan.leaf });
  made.add(leaves({ species: plan.species, twigs, height, seed: name, far, share: kept, size: size * (plan.leaf ?? 1) }));
  return made;
}
