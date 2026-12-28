// Leaves for trees and bushes. A crown is made of twigs that sit on the wood: each card shows one photographed twig with
// some forty leaves, cut to the size at which a leaf of that species measures what it does in life. Far trees use whole
// boughs, on which the leaves are just as large.
import { random, type Random } from "@moritzbrantner/asset-kit-core";
import * as THREE from "three";
import { cloud } from "./coat.ts";
import { cellOf, SPRAY_MEAN, type SprayName, SPRAYS } from "./sprays.ts";

export const SPRAY_MATERIAL = "vegetation-sprays";
const smooth = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const linear = (v: number) => (v < 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
/** Mean of the picture in linear light, by which vertex colours are divided. */
export const SPRAY_LEVEL = linear(SPRAY_MEAN);

/** Where a twig grows: its foot, the way it points, how far out of the crown it is, and which part of the plant it moves with. */
export type Twig = { foot: THREE.Vector3; way: THREE.Vector3; out: THREE.Vector3; depth: number };
export type LeafOptions = { species: SprayName; twigs: Twig[]; height: number; seed: number | string; far?: boolean; share?: number; /** Factor on the size of each card. */ size?: number };

/** One mesh of leaf cards. Colours are those of high summer; `dress` turns them with the year and the style. */
export function leaves({ species, twigs, height, seed, far = false, share = 1, size: factor = 1 }: LeafOptions): THREE.Mesh {
  const own = SPRAYS[species], rng = random(`${seed}/leaves/${far}`), kept = twigs.filter(() => rng() < share), count = kept.length;
  const position = new Float32Array(count * 12), normal = new Float32Array(count * 12), uv = new Float32Array(count * 8), colour = new Uint8Array(count * 16), wind = new Uint8Array(count * 16), index = new Uint32Array(count * 6);
  const base = new THREE.Color(own.colour), warm = new THREE.Color("#a4a83c"), cool = new THREE.Color("#2f5a3a"), c = new THREE.Color(), side = new THREE.Vector3(), face = new THREE.Vector3(), up = new THREE.Vector3(), n = new THREE.Vector3(), p = new THREE.Vector3(), p2 = new THREE.Vector3(), roll = new THREE.Quaternion();
  const card = own.leaf / (far ? own.boughShare : own.share);
  kept.forEach((twig, k) => {
    const size = card * Math.min(1.24, factor * rng.range(0.8, 1.22)), cell = cellOf(far ? own.bough : rng.pick(own.twigs)), flip = rng() < 0.5, way = twig.way;
    // Twigs lie like open hands: broad side to the light, each rolled a little its own way.
    up.copy(twig.out).multiplyScalar(0.7).add(p.set(rng.range(-0.55, 0.55), 0.75 + rng.range(-0.4, 0.4), rng.range(-0.55, 0.55)));
    side.crossVectors(way, up); if (side.lengthSq() < 1e-4) side.set(1, 0, 0); side.normalize().applyQuaternion(roll.setFromAxisAngle(way, rng.range(-0.75, 0.75)));
    face.crossVectors(side, way).normalize(); if (face.dot(up) < 0) face.negate();
    // Nothing grows into the ground.
    const low = Math.min(0, way.y) * size - Math.abs(side.y) * size * 0.5, foot = p2.copy(twig.foot); foot.y = Math.max(foot.y, 0.01 - low);
    // Shade and hue drift over the crown from bough to bough. Were every card its own colour, each would read as one giant leaf from afar.
    const drift = cloud(twig.foot.x * 0.55, twig.foot.y * 0.55, twig.foot.z * 0.55, 7), shade = (0.36 + 0.72 * smooth(0.2, 1, twig.depth)) * (0.86 + 0.28 * drift) * rng.range(0.95, 1.05), hue = cloud(twig.foot.x * 0.9, twig.foot.y * 0.9, twig.foot.z * 0.9, 23) - 0.5 + rng.range(-0.08, 0.08);
    c.copy(base).lerp(hue > 0 ? warm : cool, Math.min(1, Math.abs(hue) * 1.5) * (own.vary ?? 0.4)).multiplyScalar(shade / SPRAY_LEVEL * 1.12);
    const sway = Math.min(1, Math.max(0, twig.foot.y / height)) ** 2, phase = (Math.floor(twig.foot.x * 0.7) * 0.37 + Math.floor(twig.foot.z * 0.7) * 0.61 + Math.floor(twig.foot.y * 0.8) * 0.23) % 1;
    [[-0.5, 0], [0.5, 0], [0.5, 1], [-0.5, 1]].forEach(([x, y], q) => {
      const v = k * 4 + q, u = flip ? 0.5 - x : 0.5 + x;
      p.copy(foot).addScaledVector(side, x * size).addScaledVector(way, y * size - size * 0.03).addScaledVector(face, -y * y * size * 0.1);
      p.toArray(position, v * 3);
      // The light of the whole mass, with the lie of the twig and the bend of its rim in it.
      n.copy(twig.out).addScaledVector(face, 0.24).addScaledVector(side, x * 0.35).addScaledVector(way, (y - 0.4) * 0.35); n.y += 0.25; n.normalize().toArray(normal, v * 3);
      uv.set([cell[0] + (cell[2] - cell[0]) * u, cell[3] + (cell[1] - cell[3]) * y], v * 2);
      colour.set([c.r, c.g, c.b, 1].map((w) => Math.round(Math.min(1, Math.max(0, w)) * 255)), v * 4);
      wind.set([Math.round(sway * 255), Math.round(y * 0.8 * 255), Math.round((((phase + 1) % 1) * 0.5) * 255), 0], v * 4);
    });
    index.set([0, 1, 2, 0, 2, 3].map((q) => k * 4 + q), k * 6);
  });
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.BufferAttribute(position, 3)); geometry.setAttribute("normal", new THREE.BufferAttribute(normal, 3)); geometry.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
  geometry.setAttribute("color", new THREE.BufferAttribute(colour, 4, true)); geometry.setAttribute("_wind", new THREE.BufferAttribute(wind, 4, true)); geometry.setIndex(new THREE.BufferAttribute(index, 1));
  const mesh = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ name: SPRAY_MATERIAL, vertexColors: true, side: THREE.DoubleSide, alphaTest: 0.5, roughness: 0.9, metalness: 0 }));
  mesh.name = "leaves"; mesh.userData.foliage = true;
  return mesh;
}

/** Points of a mesh in a grid, to ask for the nearest one. */
class Near {
  private cells = new Map<string, THREE.Vector3[]>();
  constructor(points: THREE.Vector3[], private size: number) { for (const p of points) { const key = this.key(p.x, p.y, p.z), list = this.cells.get(key); if (list) list.push(p); else this.cells.set(key, [p]); } }
  private key(x: number, y: number, z: number) { return `${Math.floor(x / this.size)},${Math.floor(y / this.size)},${Math.floor(z / this.size)}`; }
  find(at: THREE.Vector3) {
    let best: THREE.Vector3 | undefined, near = Infinity; const s = this.size;
    for (let x = -1; x <= 1; x++) for (let y = -1; y <= 1; y++) for (let z = -1; z <= 1; z++) for (const p of this.cells.get(this.key(at.x + x * s, at.y + y * s, at.z + z * s)) ?? []) { const d = p.distanceToSquared(at); if (d < near) { near = d; best = p; } }
    return best;
  }
}
/** How far out of the crown each foot is: 1 at the rim, 0 in the middle. Every direction has its own rim. */
function depths(twigs: Twig[], middle: THREE.Vector3) {
  const bin = (d: THREE.Vector3) => Math.round(d.y * 3) * 100 + Math.round((Math.atan2(d.z, d.x) / Math.PI) * 6), rim = new Map<number, number>(), d = new THREE.Vector3(), at = twigs.map((t) => { d.copy(t.foot).sub(middle); const r = d.length(); return { r, b: bin(d.divideScalar(Math.max(r, 1e-6))) }; });
  for (const { r, b } of at) rim.set(b, Math.max(rim.get(b) ?? 0, r));
  twigs.forEach((t, i) => { t.depth = Math.min(1, at[i].r / (rim.get(at[i].b)! * 0.94)); });
  return twigs;
}
/** Twigs for a tree with a wooden frame. `places` are points where its crown is, with the reach around each of them. */
export function twigsOn(wood: THREE.BufferGeometry, places: { at: THREE.Vector3; across: THREE.Vector3; up: THREE.Vector3 }[], species: SprayName, options: { seed: number | string; fill?: number; far?: boolean; size?: number }): Twig[] {
  const { seed, fill = 1, far = false, size = 1 } = options, own = SPRAYS[species], card = (size * own.leaf) / (far ? own.boughShare : own.share), rng = random(`${seed}/twigs/${far}`), { position } = wood.attributes, points: THREE.Vector3[] = [], middle = new THREE.Vector3(), twigs: Twig[] = [];
  for (let i = 0; i < position.count; i++) points.push(new THREE.Vector3().fromBufferAttribute(position, i));
  const [a, b] = [new THREE.Vector3(), new THREE.Vector3()], corner = wood.index!;
  // Long branches have few corners, so points along their edges are added.
  for (let k = 0; k < corner.count; k += 3) { a.copy(points[corner.getX(k)]); b.copy(points[corner.getX(k + 1)]); const long = a.distanceTo(b); for (let s = 1; s < long / 0.18; s++) points.push(a.clone().lerp(b, (s * 0.18) / long)); }
  const wooden = new Near(points, 0.9);
  for (const { at } of places) middle.addScaledVector(at, 1 / places.length);
  const low = new THREE.Box3().setFromPoints(places.map((p) => p.at)); middle.y -= (low.max.y - low.min.y) * 0.12;
  for (const { at, across, up } of places) {
    const area = across.length() * up.length(), want = (area / (card * card)) * 1.55 * fill, count = Math.floor(want) + (rng() < want % 1 ? 1 : 0), normal = new THREE.Vector3().crossVectors(across, up).normalize(), thick = Math.sqrt(area) * 0.3;
    for (let k = 0; k < count; k++) {
      const p = at.clone().addScaledVector(across, rng.range(-0.55, 0.55)).addScaledVector(up, rng.range(-0.55, 0.55)).addScaledVector(normal, rng.range(-thick, thick)), out = p.clone().sub(middle).normalize(), hold = wooden.find(p), way = new THREE.Vector3(), foot = p.clone();
      if (hold) way.subVectors(p, hold); const gap = way.length();
      if (hold && gap > 1e-3) way.divideScalar(gap); else way.copy(out);
      way.addScaledVector(out, 0.55).add(new THREE.Vector3(rng.range(-0.4, 0.4), rng.range(-0.25, 0.45), rng.range(-0.4, 0.4))).normalize();
      // A twig starts on the wood. Where the wood is out of reach it starts among the leaves of its neighbours.
      if (hold && gap < card * 0.75) foot.copy(hold).addScaledVector(way, Math.max(0, gap - card * 0.3)); else foot.addScaledVector(way, -card * 0.45);
      twigs.push({ foot, way, out, depth: 1 });
    }
  }
  return depths(twigs, middle);
}

// ---- Bushes grow from the ground ----
export type BushPlan = { species: SprayName; height: number; width: number; stems: number; /** How far stems lean over at the tip, from upright to weeping. */ arch: number; forks: number; full: number; bark: string; round?: number };
export const BUSHES: Record<string, BushPlan> = {
  hazel: { species: "hazel", height: 2.9, width: 2.7, stems: 13, arch: 0.55, forks: 7, full: 1, bark: "#7a6a56" },
  hawthorn: { species: "hawthorn", height: 2.5, width: 2.8, stems: 7, arch: 0.35, forks: 10, full: 1.2, bark: "#6a5f55", round: 1 },
  elder: { species: "elder", height: 2.7, width: 2.6, stems: 9, arch: 0.7, forks: 7, full: 1, bark: "#8a7c68" },
  bramble: { species: "bramble", height: 1.15, width: 2.5, stems: 17, arch: 1.9, forks: 5, full: 1, bark: "#6e4038" },
  holly: { species: "holly", height: 2.5, width: 1.7, stems: 4, arch: 0.12, forks: 15, full: 1.25, bark: "#77756a", round: 0.6 },
  juniper: { species: "juniper", height: 2.3, width: 1.15, stems: 9, arch: 0.05, forks: 12, full: 1.1, bark: "#6d5240" },
};
type Branch = { points: THREE.Vector3[]; from: number; to: number };
function tubes(branches: Branch[], height: number, sides: (radius: number) => number, colour: string): THREE.Mesh {
  const position: number[] = [], normal: number[] = [], uv: number[] = [], wind: number[] = [], tint: number[] = [], index: number[] = [], x = new THREE.Vector3(), y = new THREE.Vector3(), way = new THREE.Vector3(), c = new THREE.Color(colour).multiplyScalar(2.2);
  for (const { points, from, to } of branches) {
    const n = sides(from), first = position.length / 3; let along = 0;
    points.forEach((p, k) => {
      const t = k / (points.length - 1), r = from + (to - from) * t; way.subVectors(points[Math.min(points.length - 1, k + 1)], points[Math.max(0, k - 1)]).normalize();
      if (k) along += p.distanceTo(points[k - 1]);
      x.set(1, 0, 0.3).projectOnPlane(way).normalize(); y.crossVectors(way, x);
      for (let s = 0; s <= n; s++) { const a = (s / n) * Math.PI * 2, nx = x.x * Math.cos(a) + y.x * Math.sin(a), ny = x.y * Math.cos(a) + y.y * Math.sin(a), nz = x.z * Math.cos(a) + y.z * Math.sin(a); position.push(p.x + nx * r, p.y + ny * r, p.z + nz * r); normal.push(nx, ny, nz); uv.push(s / n * Math.max(1, Math.round(from * 24)) * 0.5, along * 2); wind.push(Math.round(Math.min(1, Math.max(0, p.y / height)) ** 2 * 255), 0, 0, 0); tint.push(...[c.r, c.g, c.b, 1].map((v) => Math.round(Math.min(1, v) * 255))); }
      if (k) for (let s = 0; s < n; s++) { const a = first + (k - 1) * (n + 1) + s, b = a + n + 1; index.push(a, a + 1, b, b, a + 1, b + 1); }
    });
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(position, 3)); g.setAttribute("normal", new THREE.Float32BufferAttribute(normal, 3)); g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute("color", new THREE.BufferAttribute(new Uint8Array(tint), 4, true)); g.setAttribute("_wind", new THREE.BufferAttribute(new Uint8Array(wind), 4, true)); g.setIndex(index);
  const mesh = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ name: "vegetation-bark", roughness: 0.95, metalness: 0, vertexColors: true })); mesh.name = "stems"; return mesh;
}
/** A bush from its roots: stems that rise and lean out, side shoots on them, and leaves on the shoots. */
export function bush(name: string, options: { seed: number | string; level?: 0 | 1 }): THREE.Group {
  const plan = BUSHES[name], { seed, level = 0 } = options, { species, height, width, arch, forks } = plan, own = SPRAYS[species], far = level > 0, card = own.leaf / own.share, rng: Random = random(`${name}/${seed}`), group = new THREE.Group(), branches: Branch[] = [], twigs: Twig[] = [], middle = new THREE.Vector3(0, height * 0.32, 0);
  const grow = (from: THREE.Vector3, way: THREE.Vector3, length: number, radius: number, order: number, droop: number) => {
    const steps = order ? 4 : 7, points = [from.clone()], d = way.clone();
    for (let k = 1; k <= steps; k++) { d.y -= (droop * 1.6 * (k / steps)) / steps; d.add(new THREE.Vector3(rng.range(-0.1, 0.1), 0, rng.range(-0.1, 0.1))).normalize(); const p = points[k - 1].clone().addScaledVector(d, length / steps); p.y = Math.max(p.y, 0.05); points.push(p); }
    branches.push({ points, from: radius, to: radius * 0.3 }); return points;
  };
  const leafy = (points: THREE.Vector3[], first: number, length: number) => {
    const count = Math.max(1, Math.round((length / (card * 0.3)) * plan.full));
    for (let k = 0; k < count; k++) {
      const f = (first + (1 - first) * ((k + rng()) / count)) * (points.length - 1), i = Math.min(points.length - 2, Math.floor(f)), foot = points[i].clone().lerp(points[i + 1], f - i), along = points[i + 1].clone().sub(points[i]).normalize(), out = foot.clone().sub(middle).normalize();
      const way = along.multiplyScalar(k === count - 1 ? 1.4 : 0.55).addScaledVector(out, 0.55).add(new THREE.Vector3(rng.range(-0.75, 0.75), rng.range(-0.3, 0.6), rng.range(-0.75, 0.75))).normalize();
      if (foot.y + way.y * card < 0.02) way.setY(Math.abs(way.y)).normalize();
      twigs.push({ foot, way, out, depth: 1 });
    }
  };
  // The outline is uneven: each side of the bush has its own vigour.
  const lobe = rng.range(0, 7), vigour = (a: number) => 0.84 + 0.14 * Math.sin(a * 2 + lobe) + 0.09 * Math.sin(a * 3 - lobe * 2);
  for (let s = 0; s < plan.stems; s++) {
    const a = (s / plan.stems) * Math.PI * 2 * 1.618 * 3 + rng.range(-0.3, 0.3), inner = Math.sqrt((s + 0.4) / plan.stems), k = vigour(a) * rng.range(0.88, 1.08), lean = (width * 0.5 * inner) / height, root = new THREE.Vector3(Math.cos(a) * width * 0.09 * inner, -0.03, Math.sin(a) * width * 0.09 * inner), dome = 1 - 0.42 * inner ** 2 * (plan.round ?? 0.7);
    const length = Math.hypot(height * dome, width * 0.5 * inner) * k * (arch > 1 ? 1.35 : 1.02), way = new THREE.Vector3(Math.cos(a) * lean * (arch > 1 ? 0.75 : 1), 1, Math.sin(a) * lean * (arch > 1 ? 0.75 : 1)).normalize(), radius = (0.011 + 0.0085 * height) * rng.range(0.7, 1.15), stem = grow(root, way, length, radius, 0, arch);
    leafy(stem, arch > 1 ? 0.12 : 0.55, length * (arch > 1 ? 0.88 : 0.45));
    for (let f = 0; f < forks; f++) {
      const t = (arch > 1 ? 0.12 : 0.14) + (0.8 * (f + rng())) / forks, i = Math.min(stem.length - 2, Math.floor(t * (stem.length - 1))), from = stem[i].clone().lerp(stem[i + 1], t * (stem.length - 1) - i), away = f * 2.4 + rng.range(-0.5, 0.5) + a, reach = (width * 0.34 * (1.1 - 0.62 * t) + 0.12) * rng.range(0.75, 1.15);
      const side = new THREE.Vector3(Math.cos(away), rng.range(0.25, 0.8) + (species === "juniper" ? 1.3 : 0), Math.sin(away)).addScaledVector(from.clone().setY(0), 0.5 / Math.max(width * 0.5, 0.3)).normalize(), shoot = grow(from, side, reach, radius * 0.42 * (1.1 - t * 0.5), 1, 0.25);
      leafy(shoot, 0.12, reach);
    }
  }
  group.name = name;
  const mesh = leaves({ species, twigs: depths(twigs, middle), height, seed: `${name}/${seed}`, share: far ? 0.5 : 1, size: far ? 1.16 : 1 });
  group.add(tubes(far ? branches.filter((_, i) => i % (forks + 1) === 0 || i % 3 === 0) : branches, height, (r) => (far ? 3 : r > 0.02 ? 6 : 4), plan.bark), mesh);
  return group;
}
