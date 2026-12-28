// Light levels for the distance that keep the shape: fewer blades for herbs, no twigs for trees.
import { random } from "@moritzbrantner/asset-kit-core";
import * as THREE from "three";
import { compact, kindOf, unpack } from "./style.ts";
import { islands } from "./wind.ts";

/** A light level of a plant made of many blades or leaves: some of them, each a little larger. Stalks stay. */
export function thin<T extends THREE.Object3D>(object: T, share: number, seed = 1): T {
  const made = object.clone(true) as T, rng = random(`${seed}/thin`);
  made.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    const geometry = unpack(mesh.geometry), { position } = geometry.attributes, own = islands(geometry), corner = geometry.index ? Array.from(geometry.index.array) : Array.from({ length: position.count }, (_, i) => i);
    const centre = new Map<number, THREE.Vector4>(), size = new Map<number, number>();
    for (let i = 0; i < position.count; i++) { const c = centre.get(own[i]) ?? new THREE.Vector4(); c.x += position.getX(i); c.y += position.getY(i); c.z += position.getZ(i); c.w++; centre.set(own[i], c); }
    for (let k = 0; k < corner.length; k += 3) size.set(own[corner[k]], (size.get(own[corner[k]]) ?? 0) + 1);
    const usual = [...size.values()].sort((a, b) => a - b)[size.size >> 1], keep = new Set([...size].filter(([, n]) => rng() < share || n > usual * 4).map(([id]) => id)), grow = Math.min(1.7, share ** -0.4);
    if (!keep.size) keep.add([...size.keys()][0]);
    const index = corner.filter((_, k) => keep.has(own[corner[k - (k % 3)]]));
    for (let i = 0; i < position.count; i++) if (keep.has(own[i]) && size.get(own[i])! <= usual * 4) { const c = centre.get(own[i])!; position.setXYZ(i, c.x / c.w + (position.getX(i) - c.x / c.w) * grow, position.getY(i), c.z / c.w + (position.getZ(i) - c.z / c.w) * grow); }
    geometry.setIndex(index);
    mesh.geometry = compact(geometry);
  });
  return made;
}

/**
 * A tree without its finest twigs, which the leaves hide from afar. Reducing the whole mesh instead pulls thin branches
 * into broad shards, so every branch here stays whole or goes. `leaves` may bring the lighter crown of another level.
 */
export function boughs(tree: THREE.Object3D, share = 0.48, leaves?: THREE.Object3D): THREE.Group {
  const made = new THREE.Group();
  made.name = tree.name;
  const crown = (o: THREE.Object3D) => { const mesh = o as THREE.Mesh; return mesh.isMesh && kindOf((mesh.material as THREE.Material).name) === "crown"; }, take = (from: THREE.Object3D, wanted: (o: THREE.Object3D) => boolean) => { from.updateMatrixWorld(true); from.traverse((o) => { if (!(o as THREE.Mesh).isMesh || !wanted(o)) return; const copy = o.clone(false) as THREE.Mesh; o.matrixWorld.decompose(copy.position, copy.quaternion, copy.scale); made.add(copy); }); };
  take(leaves ?? tree, crown); take(tree, (o) => !crown(o));
  for (const o of made.children) {
    const mesh = o as THREE.Mesh, { position } = mesh.geometry.attributes, corner = mesh.geometry.index;
    if (crown(mesh) || !corner) continue;
    // How wide the wood is here: the widest facet that touches a corner.
    const wide = new Float32Array(corner.count / 3), at = new Map<string, number>(), key = (i: number) => `${Math.round(position.getX(i) * 2000)},${Math.round(position.getY(i) * 2000)},${Math.round(position.getZ(i) * 2000)}`, [a, b, c, n] = [0, 1, 2, 3].map(() => new THREE.Vector3());
    for (let t = 0; t < wide.length; t++) {
      [a, b, c].forEach((v, k) => v.fromBufferAttribute(position, corner.getX(t * 3 + k)));
      const longest = Math.max(a.distanceTo(b), b.distanceTo(c), c.distanceTo(a)), area = n.crossVectors(b.sub(a), c.sub(a)).length();
      wide[t] = area / Math.max(longest, 1e-6);
      for (let k = 0; k < 3; k++) { const id = key(corner.getX(t * 3 + k)); at.set(id, Math.max(at.get(id) ?? 0, wide[t])); }
    }
    const near = Array.from(wide, (_, t) => [0, 1, 2].map((k) => at.get(key(corner.getX(t * 3 + k)))!).sort((x, y) => x - y)[1]), least = [...near].sort((x, y) => y - x)[Math.min(near.length - 1, Math.floor(near.length * share))];
    const geometry = unpack(mesh.geometry), index: number[] = [];
    near.forEach((w, t) => { if (w >= least) index.push(corner.getX(t * 3), corner.getX(t * 3 + 1), corner.getX(t * 3 + 2)); });
    geometry.setIndex(index);
    mesh.geometry = compact(geometry);
  }
  return made;
}
