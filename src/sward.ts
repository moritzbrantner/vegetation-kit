// A sward: real blades of grass, close enough to hide the soil. One patch is made once and laid many times.
import * as THREE from "three";
import { random } from "@moritzbrantner/asset-kit-core";
import { cloud } from "./coat.ts";
import { mix, rgb } from "./climber-mesh.ts";
import type { Host } from "./host.ts";
import { type Season, SEASONS } from "./season.ts";
import { compact, type Style } from "./style.ts";
import { islands } from "./wind.ts";

export type SwardOptions = { seed?: number; /** Side of the patch in metres. */ size?: number; /** Blades on it. */ blades?: number; /** Height of the longest in metres. */ height?: number; /** Joints of a blade and how broad it is: fewer and broader for grass that is only seen from afar. */ joints?: number; breadth?: number; season?: Season; style?: Style };
type RGB = [number, number, number];
const scale = (c: RGB, k: number): RGB => [c[0] * k, c[1] * k, c[2] * k];
const greens = ["#4f6b26", "#5f7d2f", "#6f8a35", "#46622a", "#7c8f43"].map(rgb), straw = ["#a8935a", "#9a8148", "#b7a56e"].map(rgb), fresh = ["#6f9a2f", "#82ab3c", "#5f8d2c"].map(rgb);

/** One patch. Blades lean out of small tufts, bend under their own weight and are darker at the foot. */
export function sward(options: SwardOptions = {}): THREE.Mesh {
  const { seed = 1, size = 1.3, height = 0.3, season = "summer", style = "natural" } = options, rng = random(`${seed}/sward`), now = SEASONS[season], bold = style === "storybook" ? 2.6 : style === "painterly" ? 1.9 : style === "ink" ? 1.35 : 1;
  const count = Math.round((options.blades ?? 340) / (bold ** 1.1) * (season === "winter" ? 0.45 : 1)), rows = options.joints ?? (style === "storybook" ? 2 : 3), position: number[] = [], normal: number[] = [], colour: number[] = [], wind: number[] = [], index: number[] = [];
  const tufts = Array.from({ length: Math.max(8, Math.round(count / 9)) }, () => ({ x: rng.range(-0.5, 0.5) * size, z: rng.range(-0.5, 0.5) * size, tall: rng.range(0.55, 1), hue: rng(), dry: rng(), phase: rng() * 0.5 }));
  for (let b = 0; b < count; b++) {
    const tuft = tufts[Math.floor(rng() * tufts.length)], turn = rng.range(0, Math.PI * 2), out = Math.sqrt(rng()) * 0.075 * bold ** 0.5, x = tuft.x + Math.cos(turn) * out, z = tuft.z + Math.sin(turn) * out;
    const long = height * tuft.tall * rng.range(0.45, 1) * (now.fresh ? 0.82 : 1) * (season === "winter" ? 0.7 : 1), wide = rng.range(0.0065, 0.0115) * bold * (options.breadth ?? 1), lean = rng.range(0.12, 0.75) + (season === "winter" ? 0.45 : 0), aim = turn + rng.range(-0.9, 0.9), dx = Math.cos(aim), dz = Math.sin(aim), sx = -dz, sz = dx;
    const dry = Math.min(1, now.turn * 0.55 + (season === "winter" ? 0.4 : 0) + (tuft.dry > 0.86 ? 0.55 : 0) + (rng() < 0.06 ? 0.7 : 0)), live = now.fresh ? fresh[Math.floor(tuft.hue * 3)] : greens[Math.floor(tuft.hue * 5)];
    let c = scale(mix(live, straw[Math.floor(rng() * 3)], dry), rng.range(0.82, 1.18));
    if (style === "painterly") c = scale(mix(c, rng() < 0.5 ? [0.3, 0.34, 0.06] : [0.05, 0.16, 0.13], 0.3), 1.12);
    if (style === "storybook") c = scale(mix(c, [0.13, 0.36, 0.06], dry > 0.5 ? 0 : 0.35), 1.1);
    if (style === "ink") { const grey = c[0] * 0.3 + c[1] * 0.6 + c[2] * 0.1; c = rng() < 0.3 ? [0.05, 0.045, 0.04] : mix([0.8, 0.76, 0.66], scale(c, 1 / Math.max(grey, 0.02)), 0.16); }
    const first = position.length / 3, flat = style === "storybook" ? 0.55 : 0.82, tone = style === "storybook" ? (rng() < 0.5 ? 0.78 : 1.12) : 1;
    for (let r = 0; r <= rows; r++) {
      const t = r / rows, bend = lean * t * t, y = long * t * (1 - 0.32 * bend), away = long * bend * 0.8, w = r === rows ? 0 : wide * (1 - t * 0.55), dark = style === "ink" ? 1 : 0.42 + 0.58 * Math.min(1, t * 1.6);
      for (const s of r === rows ? [0] : [-0.5, 0.5]) {
        position.push(x + dx * away + sx * w * s, y, z + dz * away + sz * w * s);
        const n = new THREE.Vector3(dx * -0.5 + sx * s, 0.6, dz * -0.5 + sz * s).normalize().lerp(new THREE.Vector3(0, 1, 0), flat).normalize();
        normal.push(n.x, n.y, n.z);
        const k = scale(mix(c, scale(c, 1.25), t), dark * tone);
        colour.push(Math.min(1, k[0]), Math.min(1, k[1]), Math.min(1, k[2]), 1);
        wind.push(t ** 1.6 * 0.9, t * 0.8, tuft.phase, 0);
      }
    }
    for (let r = 0; r < rows; r++) { const a = first + r * 2; if (r === rows - 1) index.push(a, a + 1, a + 2); else index.push(a, a + 1, a + 3, a, a + 3, a + 2); }
  }
  const geometry = new THREE.BufferGeometry(), bytes = (v: number[]) => new THREE.BufferAttribute(Uint8Array.from(v, (n) => Math.round(Math.min(1, Math.max(0, n)) * 255)), 4, true);
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(position, 3)); geometry.setAttribute("normal", new THREE.Float32BufferAttribute(normal, 3)); geometry.setAttribute("color", new THREE.Float32BufferAttribute(colour.filter((_, i) => i % 4 < 3), 3)); geometry.setAttribute("_wind", bytes(wind));
  geometry.setIndex(index);
  const material = new THREE.MeshStandardMaterial({ name: "vegetation-sward", vertexColors: true, roughness: style === "natural" ? 0.72 : 1, metalness: 0, side: THREE.DoubleSide });
  material.userData.leaf = true;
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = "sward"; mesh.userData.foliage = true;
  return mesh;
}

export type CarpetOptions = { seed: number; area: [number, number, number, number]; /** Metres between patches. */ spacing?: number; /** How well grass does at a place, from 0 for none to 1 for knee high. */ lush?(x: number, z: number, y: number, normal: THREE.Vector3): number };
/** Lay patches over the ground. Each follows the slope under it and is as high as the place allows. */
export function carpet(host: Host, patches: THREE.Mesh[], options: CarpetOptions): THREE.Group {
  const { seed, area: [x0, z0, x1, z1], spacing = 0.95, lush } = options, rng = random(`${seed}/carpet`), group = new THREE.Group(), sets: THREE.Matrix4[][] = patches.map(() => []), down = new THREE.Vector3(0, -1, 0), up = new THREE.Vector3(0, 1, 0), spin = new THREE.Quaternion();
  for (let z = z0; z < z1; z += spacing) for (let x = x0; x < x1; x += spacing) {
    const px = x + rng.range(-0.3, 0.3) * spacing, pz = z + rng.range(-0.3, 0.3) * spacing, turn = rng.range(0, Math.PI * 2), pick = Math.floor(rng() * patches.length), wide = rng.range(0.9, 1.15);
    const hit = host.cast(new THREE.Vector3(px, host.bounds.max.y + 1, pz), down, 1e3);
    if (!hit || hit.normal.y < 0.6) continue;
    const good = (lush?.(px, pz, hit.point.y, hit.normal) ?? 1) * (0.62 + 0.66 * cloud(px * 0.45, 3, pz * 0.45, seed));
    if (good < 0.12) continue;
    const small = Math.min(1, 0.35 + good);
    sets[pick].push(new THREE.Matrix4().compose(hit.point.clone().addScaledVector(up, -0.012), new THREE.Quaternion().setFromUnitVectors(up, hit.normal).multiply(spin.setFromAxisAngle(up, turn)), new THREE.Vector3(wide * small, Math.min(1.35, good), wide * small)));
  }
  patches.forEach((patch, i) => {
    if (!sets[i].length) return;
    const many = new THREE.InstancedMesh(patch.geometry, patch.material, sets[i].length);
    sets[i].forEach((m, k) => many.setMatrixAt(k, m));
    many.name = patch.name; many.userData = { ...patch.userData };
    if (patch.customDepthMaterial) many.customDepthMaterial = patch.customDepthMaterial;
    group.add(many);
  });
  group.name = "carpet";
  return group;
}

/** A light level of a plant made of many blades or leaves: some of them, each a little larger. Stalks stay. */
export function thin<T extends THREE.Object3D>(object: T, share: number, seed = 1): T {
  const made = object.clone(true) as T, rng = random(`${seed}/thin`);
  made.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    const geometry = mesh.geometry.clone(), { position } = geometry.attributes, own = islands(geometry), corner = geometry.index ? Array.from(geometry.index.array) : Array.from({ length: position.count }, (_, i) => i);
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
