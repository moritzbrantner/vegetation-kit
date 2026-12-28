// What settles on a host instead of growing along it: moss on damp and shaded faces, snow on open upward ones, and
// fallen leaves. A coat is a thin shell of its own over the host's triangles, so any mesh can wear it.
import { random } from "@moritzbrantner/asset-kit-core";
import * as THREE from "three";
import type { CellName } from "./atlas.ts";
import { blade, LEAF_LEVEL, mix, rgb, Sheet } from "./climber-mesh.ts";
import { type Host, scatter } from "./host.ts";

export type CoatKind = "moss" | "snow";
export type CoatOptions = { /** 0 bare, 1 everything it can reach. */ amount: number; seed?: number; /** Longest edge of the shell in metres. */ detail?: number; /** Height of the ground, where it is dampest. */ floor?: number; /** Only here. */ within?: THREE.Box3 };

const smooth = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const hash = (x: number, y: number, z: number, s: number) => { let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(z, 1274126177) ^ Math.imul(s, 1442695041); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
/** Smooth noise in space, 0 to 1. */
export function cloud(x: number, y: number, z: number, seed: number) {
  const ix = Math.floor(x), iy = Math.floor(y), iz = Math.floor(z), e = (v: number) => v * v * (3 - 2 * v), u = e(x - ix), v = e(y - iy), w = e(z - iz);
  let sum = 0;
  for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) for (let k = 0; k < 2; k++) sum += hash(ix + i, iy + j, iz + k, seed) * (i ? u : 1 - u) * (j ? v : 1 - v) * (k ? w : 1 - w);
  return sum;
}

/** Split until no edge is longer than `size`. An edge is judged by its two ends alone, so neighbours always agree and no gap opens. */
function tessellate(host: Host, size: number, keep: (a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, normal: THREE.Vector3) => boolean, emit: (a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, normal: THREE.Vector3) => void) {
  const { position } = host.geometry.attributes, limit = size * size;
  const cut = (a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, n: THREE.Vector3, depth: number) => {
    const ab = a.distanceToSquared(b) > limit, bc = b.distanceToSquared(c) > limit, ca = c.distanceToSquared(a) > limit, long = Number(ab) + Number(bc) + Number(ca);
    if (!long || depth > 12) return emit(a, b, c, n);
    const mid = (p: THREE.Vector3, q: THREE.Vector3) => p.clone().add(q).multiplyScalar(0.5);
    if (long === 3) { const x = mid(a, b), y = mid(b, c), z = mid(c, a); for (const t of [[a, x, z], [x, b, y], [z, y, c], [x, y, z]] as const) cut(...t, n, depth + 1); return; }
    // Turn the triangle so that its first edge is a long one and, with two, the second is too.
    const [p, q, r] = ab && (long === 1 || bc) ? [a, b, c] : bc && (long === 1 || ca) ? [b, c, a] : [c, a, b], x = mid(p, q);
    if (long === 1) { cut(p, x, r, n, depth + 1); cut(x, q, r, n, depth + 1); return; }
    const y = mid(q, r);
    cut(x, q, y, n, depth + 1); cut(p, x, y, n, depth + 1); cut(p, y, r, n, depth + 1);
  };
  for (let i = 0; i < position.count; i += 3) {
    const [a, b, c] = [0, 1, 2].map((k) => new THREE.Vector3().fromBufferAttribute(position, i + k)), normal = b.clone().sub(a).cross(c.clone().sub(a)).normalize();
    if (keep(a, b, c, normal)) cut(a, b, c, normal, 0);
  }
}

const rules = {
  moss: { thick: 0.026, detail: 0.07, tile: 0.7, soften: 2 },
  snow: { thick: 0.075, detail: 0.085, tile: 1.6, soften: 5 },
};
/** One mesh lying on the host. Vertex alpha fades towards the rim and cuts the relief in the texture's alpha, so the edge is ragged. */
export function coat(host: Host, kind: CoatKind, options: CoatOptions): THREE.Mesh {
  const rule = rules[kind], { amount, seed = 1, detail = rule.detail, floor = host.bounds.min.y, within } = options;
  type Place = { at: THREE.Vector3; normal: THREE.Vector3; height: number; near: number[]; share: number };
  const places: Place[] = [], known = new Map<number, number>(), faces: [number, number, number, number][] = [], box = new THREE.Box3();
  const place = (p: THREE.Vector3, normal: THREE.Vector3, weight: number) => {
    const key = ((Math.round(p.x * 1000) + 65536) * 131072 + Math.round(p.y * 1000) + 65536) * 131072 + Math.round(p.z * 1000);
    let i = known.get(key);
    if (i === undefined) known.set(key, i = places.push({ at: p, normal: new THREE.Vector3(), height: 0, near: [], share: 0 }) - 1);
    places[i].normal.addScaledVector(normal, weight);
    return i;
  };
  if (amount > 0) tessellate(host, detail, (a, b, c, n) => (kind === "snow" ? n.y > -0.4 : n.y > -0.75) && (!within || within.intersectsBox(box.setFromPoints([a, b, c]))), (a, b, c, n) => {
    const weight = b.clone().sub(a).cross(c.clone().sub(a)).length(), ids = [place(a, n, weight), place(b, n, weight), place(c, n, weight)], axis = Math.abs(n.y) > 0.6 ? 1 : Math.abs(n.x) > Math.abs(n.z) ? 0 : 2;
    faces.push([ids[0], ids[1], ids[2], axis]);
    for (let k = 0; k < 3; k++) places[ids[k]].near.push(ids[(k + 1) % 3]);
  });
  for (const p of places) {
    p.normal.normalize();
    const { at, normal } = p, patch = cloud(at.x * 2.1, at.y * 2.1, at.z * 2.1, seed) * 0.62 + cloud(at.x * 7, at.y * 7, at.z * 7, seed + 9) * 0.38, up = normal.y;
    if (kind === "moss") {
      const sky = host.sky(at, normal), sun = host.sunlight(at, normal), damp = Math.exp(-Math.max(0, at.y - floor) * 1.1);
      p.share = smooth(-0.55, 0.85, up) * 0.62 + (1 - sun) * 0.24 + damp * 0.22 + (sky < 0.5 ? 0.08 : 0) + (patch - 0.5) * 1.15 - (1.12 - amount * 0.95);
      p.height = Math.min(1, Math.max(-0.25, p.share * 2.6)) * (0.55 + 0.75 * cloud(at.x * 15, at.y * 15, at.z * 15, seed + 3));
    } else {
      p.share = smooth(0.25, 0.7, up) * smooth(0.12, 0.5, host.sky(at, normal)) * 1.35 + (patch - 0.5) * 0.7 * (1.1 - amount) - (1 - amount) * 0.9 - 0.18;
      p.height = Math.min(1, Math.max(-0.4, p.share * 1.7)) * (0.8 + 0.4 * cloud(at.x * 3, at.y * 3, at.z * 3, seed + 3));
    }
  }
  // Rounds the rim and fills small steps.
  for (let pass = 0; pass < rule.soften; pass++) { const next = places.map((p) => (p.near.length ? p.height * 0.5 + (0.5 * p.near.reduce((n, i) => n + places[i].height, 0)) / p.near.length : p.height)); next.forEach((h, i) => { places[i].height = h; }); }
  // Normals of the raised surface, one per place.
  const raised = places.map((p) => p.at.clone().addScaledVector(kind === "snow" ? p.normal.clone().lerp(new THREE.Vector3(0, 1, 0), 0.6).normalize() : p.normal, 0.0025 + Math.max(0, p.height) * rule.thick)), normals = places.map(() => new THREE.Vector3()), cover = (i: number) => smooth(-0.12, 0.3, places[i].height), kept = faces.filter(([a, b, c]) => Math.max(cover(a), cover(b), cover(c)) > 0.5);
  for (const [a, b, c] of kept) { const n = raised[b].clone().sub(raised[a]).cross(raised[c].clone().sub(raised[a])); for (const i of [a, b, c]) normals[i].add(n); }
  const position: number[] = [], normal: number[] = [], uv: number[] = [], colour: number[] = [], index: number[] = [], made = new Map<number, number>();
  for (const [a, b, c, axis] of kept) for (const i of [a, b, c]) {
    const id = i * 3 + axis;
    let v = made.get(id);
    if (v === undefined) {
      made.set(id, v = position.length / 3);
      const p = raised[i], n = normals[i].lengthSq() > 0 ? normals[i].clone().normalize() : places[i].normal, h = Math.max(0, places[i].height), tone = cloud(p.x * 3.3, p.y * 3.3, p.z * 3.3, seed + 5);
      position.push(p.x, p.y, p.z); normal.push(n.x, n.y, n.z);
      const [s, t] = axis === 1 ? [p.x, p.z] : axis === 0 ? [p.z, -p.y] : [p.x, -p.y];
      uv.push(s / rule.tile, t / rule.tile);
      // Dry rims, lush middles.
      const c = kind === "snow" ? [1, 1, 1] : mix(mix(rgb("#a08d5c"), rgb("#f4f2e4"), smooth(0, 0.4, h)), rgb("#e6dc92"), smooth(0.45, 0.8, tone) * 0.6);
      colour.push(c[0], c[1], c[2], cover(i));
    }
    index.push(v);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(position, 3));
  geometry.setAttribute("normal", new THREE.Float32BufferAttribute(normal, 3));
  geometry.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  geometry.setAttribute("color", new THREE.BufferAttribute(Uint8Array.from(colour, (v) => Math.round(Math.min(1, v) * 255)), 4, true));
  geometry.setIndex(index);
  const mesh = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ name: `vegetation-${kind}`, vertexColors: true, alphaTest: 0.5, roughness: kind === "snow" ? 0.75 : 0.95, metalness: 0 }));
  mesh.name = kind;
  return mesh;
}

/** Leaves lying where they fell: flat on upward faces, more of them in corners and under trees. */
export function litter(host: Host, options: { count: number; seed: number; cells?: CellName[]; size?: [number, number]; colours?: string[]; within?: THREE.Box3; above?: number }): THREE.Mesh {
  const { count, seed, cells = ["litter", "maple"], size = [0.055, 0.11], colours, within } = options, rng = random(`${seed}/litter`), sheet = new Sheet(), up = new THREE.Vector3(0, 1, 0);
  let left = count;
  for (const { point, normal } of scatter(host, count * 14, rng).points) {
    if (left <= 0) break;
    const n = normal.y < 0 ? normal.clone().negate() : normal;
    if (n.y < 0.6 || (within && !within.containsPoint(point))) continue;
    const sky = host.sky(point, n);
    if (sky < 0.12 || rng() > 1.15 - sky * 0.75) continue;
    left--;
    const lie = n.clone().addScaledVector(new THREE.Vector3(rng.range(-1, 1), 0, rng.range(-1, 1)), 0.28).normalize(), turn = rng.range(0, 7), aim = new THREE.Vector3(Math.cos(turn), 0, Math.sin(turn)).projectOnPlane(lie).normalize(), length = rng.range(...size), cell = rng.pick(cells), level = cell === "litter" || cell === "maple" ? 1 : LEAF_LEVEL, tint = colours ? rgb(rng.pick(colours)) : [1, 1, 1], k = rng.range(0.75, 1.05) / level;
    blade(sheet, { base: point.clone().addScaledVector(n, 0.006 + rng() * 0.008).addScaledVector(aim, -length / 2), aim, normal: lie, mass: up, length, width: length, cell, shape: rng.int(0, 63), mirrored: rng() < 0.5, rows: 2, fold: rng.range(-0.08, 0.12), curl: rng.range(-0.35, 0.1), colour: [Math.min(1, tint[0] * k), Math.min(1, tint[1] * k), Math.min(1, tint[2] * k)], wind: [0, 0, 0] });
  }
  const mesh = new THREE.Mesh(sheet.geometry(), new THREE.MeshStandardMaterial({ name: "vegetation-leaves", vertexColors: true, roughness: 0.7, side: THREE.DoubleSide, alphaTest: 0.5 }));
  mesh.name = "litter";
  mesh.userData.foliage = true;
  return mesh;
}
