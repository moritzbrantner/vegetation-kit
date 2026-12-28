// Ground to plant on: a height field with its own texture coordinates in metres.
import * as THREE from "three";
import { cloud } from "./coat.ts";

export type Ground = { size: number; height(x: number, z: number): number; mesh: THREE.Mesh };
const smooth = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
/** `tint` answers the colour of a place as a factor on the texture. */
export function ground(size: number, height: (x: number, z: number) => number, options: { segments?: number; tile?: number; material?: string; tint?(x: number, z: number, y: number, steep: number): [number, number, number]; round?: boolean; /** 0 spaces the rows evenly, towards 1 they gather in the middle. */ gather?: number } = {}): Ground {
  const { segments = 150, tile = 2.2, material = "vegetation-ground", tint, round, gather = 0 } = options, position: number[] = [], uv: number[] = [], colour: number[] = [], normal: number[] = [], index: number[] = [], e = size / segments / 2;
  const spot = (i: number) => { const u = (i / segments) * 2 - 1; return (u * (1 - gather) + u ** 3 * gather) * size * 0.5; };
  for (let j = 0; j <= segments; j++) for (let i = 0; i <= segments; i++) {
    const x = spot(i), z = spot(j), y = height(x, z), n = new THREE.Vector3(height(x - e, z) - height(x + e, z), e * 2, height(x, z - e) - height(x, z + e)).normalize();
    position.push(x, y, z); normal.push(n.x, n.y, n.z); uv.push(x / tile, z / tile); colour.push(...(tint?.(x, z, y, Math.acos(n.y)) ?? [1, 1, 1]));
    if (i && j) { const a = j * (segments + 1) + i, b = a - 1, c = a - segments - 1, d = c - 1; if (!round || Math.hypot(x, z) < size / 2) index.push(d, b, a, d, a, c); }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(position, 3)); geometry.setAttribute("normal", new THREE.Float32BufferAttribute(normal, 3)); geometry.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2)); geometry.setAttribute("color", new THREE.Float32BufferAttribute(colour, 3));
  geometry.setIndex(index);
  const mesh = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ name: material, vertexColors: true, roughness: 0.95, metalness: 0 }));
  mesh.name = "ground";
  return { size, height, mesh };
}
/** Rolling ground with a stream along z. */
export function valley(seed: number, depth = 2.6) {
  const bed = (z: number) => Math.sin(z * 0.21 + seed) * 2.2 + Math.sin(z * 0.09 + seed * 2) * 2.4 - 3;
  return (x: number, z: number) => {
    const away = Math.abs(x - bed(z)), bank = smooth(0.7, 7.5, away) * depth + smooth(4, 14, away) * depth * 0.5;
    return bank - 0.35 + (cloud(x * 0.16, 1, z * 0.16, seed) - 0.5) * 1.7 * smooth(1, 6, away) + (cloud(x * 0.7, 5, z * 0.7, seed) - 0.5) * 0.22 * smooth(0.6, 2, away);
  };
}
