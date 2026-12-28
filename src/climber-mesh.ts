// Turn a grown climber into meshes at any age up to the one it was grown to. Stems thicken with all they feed, leaves
// unfold, and everything carries `_WIND`. Triangles are in order of birth, so drawing only the first ones shows a
// younger plant without a rebuild.
import * as THREE from "three";
import { cell, type CellName } from "./atlas.ts";
import type { Climber, LeafSite } from "./climber.ts";
import { LIFT } from "./climber.ts";
import type { Season } from "./season.ts";
import { SEASONS } from "./season.ts";

export type ClimberMeshOptions = { age?: number; /** 0 is full detail, 2 is for the distance. */ level?: 0 | 1 | 2; season?: Season; /** Leave the leaves to a style that builds its own. */ leaves?: boolean };
type RGB = [number, number, number];
/** Mean brightness, in linear light, that the neutral textures keep. COLOR_0 divides it out. */
export const LEAF_LEVEL = 0.507, BARK_LEVEL = 0.342;
const colours = new Map<string, RGB>();
/** A CSS colour in linear light. */
export function rgb(css: string): RGB { let c = colours.get(css); if (!c) colours.set(css, c = new THREE.Color(css).toArray() as RGB); return c; }
export const mix = (a: RGB, b: RGB, t: number): RGB => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const smooth = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

/** Grows one indexed mesh. */
export class Sheet {
  position: number[] = []; normal: number[] = []; tangent: number[] = []; uv: number[] = []; colour: number[] = []; wind: number[] = []; index: number[] = [];
  get count() { return this.position.length / 3; }
  vertex(p: THREE.Vector3, n: THREE.Vector3, t: THREE.Vector3, w: number, u: number, v: number, c: RGB, wind: [number, number, number]) {
    this.position.push(p.x, p.y, p.z); this.normal.push(n.x, n.y, n.z); this.tangent.push(t.x, t.y, t.z, w); this.uv.push(u, v); this.colour.push(c[0], c[1], c[2]); this.wind.push(wind[0], wind[1], wind[2], 0);
  }
  geometry() {
    const g = new THREE.BufferGeometry(), small = this.colour.every((v) => v <= 1);
    g.setAttribute("position", new THREE.Float32BufferAttribute(this.position, 3));
    g.setAttribute("normal", new THREE.Float32BufferAttribute(this.normal, 3));
    g.setAttribute("tangent", new THREE.Float32BufferAttribute(this.tangent, 4));
    g.setAttribute("uv", new THREE.Float32BufferAttribute(this.uv, 2));
    if (small) { const c = new Uint8Array(this.count * 4); for (let i = 0; i < this.count; i++) c.set([this.colour[i * 3] * 255 + 0.5, this.colour[i * 3 + 1] * 255 + 0.5, this.colour[i * 3 + 2] * 255 + 0.5, 255], i * 4); g.setAttribute("color", new THREE.BufferAttribute(c, 4, true)); }
    else g.setAttribute("color", new THREE.Float32BufferAttribute(this.colour, 3));
    g.setAttribute("_wind", new THREE.BufferAttribute(Uint8Array.from(this.wind, (v) => Math.round(Math.min(1, Math.max(0, v)) * 255)), 4, true));
    g.setIndex(this.index);
    return g;
  }
}
export type Blade = {
  base: THREE.Vector3; aim: THREE.Vector3; normal: THREE.Vector3; /** Bends the shading towards the whole mass of leaves. */ mass?: THREE.Vector3;
  length: number; width: number; cell: CellName; shape: number; mirrored?: boolean; rows: number; /** Depth of the crease along the middle. */ fold: number; curl: number;
  colour: RGB; tip?: RGB; wind: [number, number, number];
};
const p = new THREE.Vector3(), n = new THREE.Vector3(), t = new THREE.Vector3(), side = new THREE.Vector3(), back = new THREE.Vector3();
/** A leaf with a crease and a bend. `rows` 0 is a flat pyramid of four triangles, more rows bend better, and -1 is a plain card for the distance. */
export function blade(sheet: Sheet, b: Blade) {
  const { u0, u1, v0, v1 } = cell(b.cell, b.shape), first = sheet.count, w = b.mirrored ? -1 : 1, mass = b.mass ?? b.normal;
  side.crossVectors(b.aim, b.normal).normalize();
  t.copy(side).multiplyScalar(w);
  const point = (x: number, y: number) => {
    const bend = b.curl * y * y, lift = b.fold * (0.5 - Math.abs(x)) * 2;
    p.copy(b.base).addScaledVector(side, x * b.width).addScaledVector(b.aim, y * b.length * (1 - bend * 0.35)).addScaledVector(b.normal, (lift * b.width - bend * b.length) * Math.min(1, y * 4 + 0.2));
    n.copy(b.normal).addScaledVector(mass, 0.35).addScaledVector(side, x * (0.5 + b.fold * 2)).addScaledVector(b.aim, bend * 1.4).normalize();
    const c = b.tip ? mix(b.colour, b.tip, y) : b.colour;
    sheet.vertex(p, n, t, w, u0 + (u1 - u0) * (x * w + 0.5), v0 + (v1 - v0) * y, c, [b.wind[0], b.wind[1] * y, b.wind[2]]);
  };
  if (b.rows < 0) { point(-0.5, 0); point(0.5, 0); point(0.5, 1); point(-0.5, 1); sheet.index.push(first, first + 1, first + 2, first, first + 2, first + 3); return; }
  if (b.rows === 0) {
    point(-0.5, 0); point(0.5, 0); point(0.5, 1); point(-0.5, 1); point(0, 0.5);
    sheet.index.push(first, first + 1, first + 4, first + 1, first + 2, first + 4, first + 2, first + 3, first + 4, first + 3, first, first + 4);
    return;
  }
  for (let r = 0; r <= b.rows; r++) for (const x of [-0.5, 0, 0.5]) point(x, r / b.rows);
  for (let r = 0; r < b.rows; r++) for (let c = 0; c < 2; c++) { const i = first + r * 3 + c; sheet.index.push(i, i + 1, i + 4, i, i + 4, i + 3); }
}

/** How strongly something hanging moves: nothing at its hold, full after a good metre. */
const swing = (free: number) => Math.min(1, Math.max(0, free) / 1.2);
/** Every leaf's own colour, without the seasons. */
export function leafColour(climber: Climber, leaf: LeafSite, age: number): RGB {
  const [young, grown, deep] = climber.species.greens.map(rgb), fresh = 1 - smooth(0.015, 0.1, age - leaf.born);
  const base = mix(mix(deep, grown, smooth(0.15, 0.75, leaf.light + (leaf.shade - 0.5) * 0.35)), young, Math.min(1, fresh * 0.85 + (leaf.shade > 0.86 ? 0.35 : 0)));
  const k = 0.82 + 0.36 * ((leaf.shade * 7.13) % 1);
  return [base[0] * k, base[1] * k, base[2] * k];
}

export type Stems = { radius: Float32Array; feed: Float32Array };
/** Thickness of every stem at an age: it carries all that grew beyond it. */
export function thickness(climber: Climber, age: number): Stems {
  const { nodes, species: { stem } } = climber, feed = new Float32Array(nodes.length), radius = new Float32Array(nodes.length);
  for (let i = nodes.length - 1; i > 0; i--) {
    const node = nodes[i];
    if (node.parent < 0 || node.from >= age) continue;
    const grown = Math.min(1, (age - node.from) / (node.born - node.from));
    feed[node.parent] += feed[i] + grown * node.point.distanceTo(nodes[node.parent].point);
  }
  for (let i = 0; i < nodes.length; i++) radius[i] = Math.min(stem.most, stem.tip + stem.gain * Math.sqrt(feed[i]));
  return { radius, feed };
}

type Ring = { at: THREE.Vector3; out: THREE.Vector3; r: number; along: number; free: number; phase: number; born: number };
/** Leave out rings where the stem runs straight on: nowhere farther off than `off` metres or `share` of its thickness. */
function straighten(rings: Ring[], off: number, share: number): Ring[] {
  const keep = new Set([0, rings.length - 1]), line = new THREE.Line3(), on = new THREE.Vector3();
  const part = (a: number, b: number) => {
    if (b - a < 2) return;
    line.set(rings[a].at, rings[b].at); let worst = 0, at = -1;
    for (let k = a + 1; k < b; k++) { const ring = rings[k], t = line.closestPointToPointParameter(ring.at, true), away = line.at(t, on).distanceTo(ring.at) + Math.abs(ring.r - (rings[a].r + (rings[b].r - rings[a].r) * t)) * 0.7 + (1 - ring.out.dot(rings[a].out)) * ring.r, much = away / (off + ring.r * share); if (much > worst) { worst = much; at = k; } }
    // A long straight piece still needs rings, so that it can move in the wind and grow in steps.
    if (worst > 1 || b - a > 9) { const k = worst > 1 ? at : (a + b) >> 1; keep.add(k); part(a, k); part(k, b); }
  };
  part(0, rings.length - 1);
  return rings.filter((_, k) => keep.has(k));
}
function stems(climber: Climber, age: number, level: number) {
  const { nodes, species: { stem } } = climber, sheet = new Sheet(), { radius } = thickness(climber, age), root = stem.bark === "root", births: [number, number, number][] = [];
  const shoots = new Map<number, number[]>();
  nodes.forEach((node, i) => { if (node.parent < 0 || node.from >= age) return; const list = shoots.get(node.shoot); if (list) list.push(i); else shoots.set(node.shoot, [i]); });
  const [young, old] = stem.colour.map(rgb), tile = root ? 0.55 : 0.4;
  for (const [id, list] of shoots) {
    const last = nodes[list.at(-1)!], start = nodes[nodes[list[0]].parent], thick = radius[list[0]];
    if (level === 1 && thick < stem.tip * 2.4) continue;
    if (level === 2 && thick < stem.tip * 3) continue;
    let rings: Ring[] = [{ at: start.point.clone(), out: start.normal.clone(), r: Math.min(radius[nodes[list[0]].parent], thick * 1.2), along: 0, free: start.free, phase: nodes[list[0]].phase, born: nodes[list[0]].from }];
    for (const i of list) {
      const node = nodes[i], part = Math.min(1, (age - node.from) / (node.born - node.from)), previous = nodes[node.parent];
      rings.push({ at: previous.point.clone().lerp(node.point, part), out: node.normal.clone(), r: radius[i] * (node === last ? 0.45 : 1), along: rings.at(-1)!.along + part * node.point.distanceTo(previous.point), free: previous.free + (node.free - previous.free) * part, phase: node.phase, born: node.from });
    }
    // Lift thick stems, so that they lie on the stone instead of in it.
    for (const ring of rings) ring.at.addScaledVector(ring.out, Math.max(0, ring.r * (root ? 0.5 : 0.7) - LIFT));
    // Old wood runs in wide bends. It may swing outwards but never sinks deeper than it was.
    for (let pass = Math.min(6, Math.floor(thick / 0.007)); pass > 0; pass--) for (let k = 1; k < rings.length - 1; k++) {
      const ring = rings[k], shift = rings[k - 1].at.clone().add(rings[k + 1].at).multiplyScalar(0.5).sub(ring.at).multiplyScalar(0.6 * Math.min(1, ring.r / 0.02));
      ring.at.add(shift.addScaledVector(ring.out, Math.max(0, -shift.dot(ring.out))));
      ring.r = ring.r * 0.6 + (rings[k - 1].r + rings[k + 1].r) * 0.2;
    }
    if (level === 0 && thick > 0.014) { // Old wood bends without corners.
      const curve = new THREE.CatmullRomCurve3(rings.map((r) => r.at), false, "centripetal"), fine: Ring[] = [];
      rings.forEach((ring, k) => { fine.push(ring); const next = rings[k + 1]; if (next) fine.push({ at: curve.getPoint((k + 0.5) / (rings.length - 1)), out: ring.out.clone().add(next.out).normalize(), r: (ring.r + next.r) / 2, along: (ring.along + next.along) / 2, free: (ring.free + next.free) / 2, phase: next.phase, born: next.born }); });
      rings = fine;
    }
    rings = straighten(rings, [0.002, 0.006, 0.014][level], [0.3, 0.5, 0.9][level]);
    const sides = Math.max(3, Math.round((thick > 0.03 ? 9 : thick > 0.012 ? 6 : thick > 0.006 ? 4 : 3) / (1 + level * 0.6))), turns = Math.max(1, Math.round((thick * Math.PI * 2) / tile)), stretch = turns / Math.max(tile * turns, thick * Math.PI * 2);
    const lobes = level === 0 && thick > 0.009 ? 1 : 0, offset = (id * 2.399) % 6.283, forward = new THREE.Vector3(), out = new THREE.Vector3(), across = new THREE.Vector3(), radial = new THREE.Vector3(), round = new THREE.Vector3(), at = new THREE.Vector3(), normal = new THREE.Vector3();
    rings.forEach((ring, k) => {
      const a = rings[Math.max(0, k - 1)].at, b = rings[Math.min(rings.length - 1, k + 1)].at, first = sheet.count;
      forward.subVectors(b, a); if (forward.lengthSq() < 1e-12) forward.set(0, 1, 0); forward.normalize();
      out.copy(ring.out).addScaledVector(forward, -ring.out.dot(forward)); if (out.lengthSq() < 1e-6) out.set(forward.z, 0.01, -forward.x); out.normalize();
      across.crossVectors(forward, out);
      const c = mix(young, old, smooth(0.002, 0.012, ring.r)), shade = 0.88 + 0.12 * Math.sin(ring.along * 9 + offset), wind: [number, number, number] = [swing(ring.free), 0, ring.phase];
      for (let s = 0; s <= sides; s++) {
        // The seam lies against the host.
        const angle = (s / sides) * Math.PI * 2 + Math.PI, cos = Math.cos(angle), sin = Math.sin(angle), twist = root ? ring.along * 1.5 : ring.along * 7;
        const bump = lobes * (0.13 * Math.sin(2 * angle + twist + offset) + 0.07 * Math.sin(5 * angle - twist * 0.6 + offset * 2) + 0.05 * Math.sin(ring.along * 23 + angle + offset)), slope = lobes * (0.26 * Math.cos(2 * angle + twist + offset) + 0.35 * Math.cos(5 * angle - twist * 0.6 + offset * 2));
        const wide = root ? 1.25 : 1, high = root ? 0.78 : 1;
        radial.copy(out).multiplyScalar(cos * high).addScaledVector(across, sin * wide);
        round.copy(out).multiplyScalar(-sin * high).addScaledVector(across, cos * wide).normalize();
        at.copy(ring.at).addScaledVector(radial, ring.r * (1 + bump));
        normal.copy(out).multiplyScalar(cos / high).addScaledVector(across, sin / wide).normalize().addScaledVector(round, -slope * 0.8).normalize();
        const dark = shade * (0.62 + 0.38 * (0.5 + 0.5 * cos));
        sheet.vertex(at, normal, round, 1, (s / sides) * turns, -ring.along * stretch, [Math.min(1, (c[0] * dark) / BARK_LEVEL), Math.min(1, (c[1] * dark) / BARK_LEVEL), Math.min(1, (c[2] * dark) / BARK_LEVEL)], wind);
      }
      if (k === 0) return;
      const before = first - sides - 1, from = sheet.index.length;
      for (let s = 0; s < sides; s++) sheet.index.push(before + s, before + s + 1, first + s + 1, before + s, first + s + 1, first + s);
      births.push([ring.born, from, sheet.index.length]);
    });
  }
  // Oldest first.
  births.sort((a, b) => a[0] - b[0]);
  const index: number[] = [], when: number[] = [];
  for (const [born, from, to] of births) { for (let i = from; i < to; i++) index.push(sheet.index[i]); when.push(born, index.length); }
  sheet.index = index;
  return { sheet, when };
}

const UP = new THREE.Vector3(0, 1, 0);
/** Leaves, stalks and flowers at an age and in a season. */
function foliage(climber: Climber, age: number, level: number, season: Season) {
  const sheet = new Sheet(), when: number[] = [], { species, nodes } = climber, { leaf, bloom } = species, now = SEASONS[season], evergreen = !species.autumn;
  if (!leaf) return { sheet, when };
  // Under a dense sheet of small leaves most of a plant is hidden, so almost half of them stays away.
  const share = level === 0 ? (leaf.cluster ? 0.53 : 1) : level === 1 ? 0.31 : leaf.cluster ? 0.16 : 0.26, bigger = level === 0 ? (leaf.cluster ? 1.28 : 1) : level === 1 ? 1.66 : leaf.cluster ? (leaf.cell === "oval" ? 1.9 : 3) : 1.6, tall = leaf.cell === "pinnate";
  const keep = evergreen ? 1 : now.leaves, aim = new THREE.Vector3(), normal = new THREE.Vector3(), base = new THREE.Vector3(), slip = new THREE.Vector3();
  for (const site of climber.leaves) {
    if (site.born >= age) break;
    const pick = (site.shade * 13.7) % 1, fall = (site.shade * 29.3) % 1;
    if (pick >= share || fall >= keep) continue;
    const grown = 0.18 + 0.82 * smooth(0, 0.07, age - site.born), size = site.size * grown * bigger * (evergreen ? 1 : now.size);
    aim.subVectors(site.tip, site.base).normalize();
    normal.copy(site.normal);
    base.copy(site.foot).lerp(site.base, Math.min(1, grown * 1.1));
    let colour = leafColour(climber, site, age);
    if (species.autumn && now.turn > 0) { const at = site.shade * species.autumn.length, turned = rgb(species.autumn[Math.floor(at)]); colour = mix(colour, turned, smooth(0, 0.35, now.turn * 1.25 - (1 - site.light) * 0.55 - fall * 0.25)); }
    else if (evergreen) colour = mix(colour, rgb("#4a4a24"), now.dull);
    else if (now.fresh > 0) colour = mix(colour, rgb(species.greens[0]), now.fresh * 0.7);
    const node = nodes[site.node], wind: [number, number, number] = [swing(site.free), 1, site.free > 0 ? site.phase : (site.shade * 5.7) % 1];
    let lit: RGB = [colour[0] / LEAF_LEVEL, colour[1] / LEAF_LEVEL, colour[2] / LEAF_LEVEL];
    if (now.snow > 0 && normal.y > 0.25 && site.light > 0.25) { const lie = smooth(0.25, 0.75, normal.y) * smooth(0.25, 0.6, site.light + (pick - 0.5) * 0.3); lit = mix(lit, [1.75, 1.82, 1.95], lie); }
    const cluster = level === 2 && (evergreen || now.leaves > 0.2) && leaf.cluster;
    // A thin stalk from the stem to the leaf.
    if (level === 0 && site.foot.distanceTo(base) > 0.034) {
      slip.subVectors(base, site.foot).normalize();
      const first = sheet.count, { u0, u1, v0, v1 } = cell(leaf.cell, site.shape), u = (u0 + u1) / 2, v = v0 + (v1 - v0) * (tall ? 0.1 : 0.45), half = 0.0011 + size * 0.0055, stalk = mix(rgb(species.stem.colour[0]), colour, 0.35), wide = new THREE.Vector3().crossVectors(slip, node.normal).normalize().multiplyScalar(half), c: RGB = [Math.min(1, stalk[0] * 1.6), Math.min(1, stalk[1] * 1.6), Math.min(1, stalk[2] * 1.6)];
      for (const [end, k] of [[site.foot, 0], [base, 1]] as const) for (const x of [-1, 1]) sheet.vertex(p.copy(end).addScaledVector(wide, x), node.normal, slip, 1, u + x * 0.0004, v, c, [wind[0], 0, wind[2] + 0 * k]);
      sheet.index.push(first, first + 1, first + 3, first, first + 3, first + 2);
    }
    blade(sheet, { base, aim, normal, mass: node.normal, length: size * (cluster ? 1 : 1), width: size * (cluster ? 1 : leaf.aspect), cell: cluster || leaf.cell, shape: site.shape, mirrored: site.mirrored, rows: level > 0 ? -1 : tall ? 3 : leaf.size[1] > 0.15 ? 2 : 0, fold: 0.1, curl: leaf.curl * (0.6 + site.shade * 0.8), colour: lit, wind });
    when.push(site.born, sheet.index.length);
  }
  if (bloom && now.bloom === bloom.season) for (const site of climber.blooms) {
    if (site.born >= age - 0.06) continue;
    if (level > 0 && (site.tint * 0.37) % 1 > 0.7) continue;
    const grown = smooth(0.06, 0.2, age - site.born), size = site.size * (0.35 + 0.65 * grown), colour = rgb(bloom.colours[site.tint % bloom.colours.length]), wind: [number, number, number] = [swing(site.free + size * 0.5), 0.8, site.phase];
    if (bloom.cell === "raceme") raceme(sheet, site.base, size, colour, wind, level, site.tint);
    else { normal.copy(site.normal).addScaledVector(UP, 0.35).normalize(); aim.copy(UP).addScaledVector(normal, -normal.y).normalize(); blade(sheet, { base: base.copy(site.base).addScaledVector(aim, -size / 2), aim, normal, length: size, width: size, cell: bloom.cell, shape: site.tint, rows: 0, fold: -0.12, curl: 0, colour, wind }); }
    when.push(1, sheet.index.length);
  }
  return { sheet, when };
}
/** A hanging chain of flowers: single petals near by, crossed cards farther off. */
function raceme(sheet: Sheet, top: THREE.Vector3, length: number, colour: RGB, wind: [number, number, number], level: number, seed: number) {
  const down = new THREE.Vector3(0, -1, 0), hash = (k: number) => { const x = Math.sin(seed * 12.9898 + k * 78.233) * 43758.5453; return x - Math.floor(x); };
  if (level > 0) {
    for (let k = 0; k < (level === 1 ? 2 : 1); k++) { const a = seed + k * 1.57, normal = new THREE.Vector3(Math.cos(a), 0, Math.sin(a)); blade(sheet, { base: top, aim: down, normal, length, width: length * 0.5, cell: "raceme", shape: seed + k, rows: 0, fold: 0, curl: 0, colour, tip: mix(colour, rgb("#6a4bb0"), 0.35), wind }); }
    return;
  }
  const count = Math.round(length * 105), out = new THREE.Vector3(), at = new THREE.Vector3(), aim = new THREE.Vector3();
  blade(sheet, { base: top, aim: down, normal: new THREE.Vector3(1, 0, 0), length, width: length * 0.42, cell: "raceme", shape: seed, rows: 2, fold: 0, curl: 0, colour, tip: mix(colour, rgb("#6a4bb0"), 0.35), wind });
  for (let k = 0; k < count; k++) {
    const d = k / count, angle = k * 2.39996 + seed, reach = length * 0.2 * Math.pow(Math.sin(Math.PI * Math.min(1, 0.16 + 0.84 * d)), 0.7) * (1.05 - d * 0.55), petal = length * 0.1 * (1.1 - d * 0.62) * (0.85 + 0.3 * hash(k));
    out.set(Math.cos(angle), 0.15, Math.sin(angle)).normalize();
    at.copy(top).addScaledVector(down, length * (0.05 + 0.93 * d)).addScaledVector(out, reach * (0.55 + 0.45 * hash(k + 91)));
    const bud = mix(mix(colour, rgb("#ffffff"), 0.25 * (1 - d) + 0.2 * hash(k + 7)), rgb("#5f3fae"), 0.5 * d * d);
    // The standard opens upwards, the keel below it is darker.
    aim.copy(UP).multiplyScalar(0.8).addScaledVector(out, 0.55).normalize();
    blade(sheet, { base: at, aim, normal: n.copy(out).multiplyScalar(0.9).addScaledVector(UP, -0.35).normalize().clone(), mass: out, length: petal * 1.2, width: petal * 1.35, cell: "petal", shape: 0, rows: 0, fold: -0.16, curl: 0.25, colour: bud, wind });
    if (d < 0.85 && k % 2 === 0) { aim.copy(out).multiplyScalar(0.8).addScaledVector(down, 0.5).normalize(); blade(sheet, { base: at, aim, normal: n.copy(UP).addScaledVector(out, 0.4).normalize().clone(), mass: out, length: petal * 0.95, width: petal * 0.6, cell: "petal", shape: 1, rows: 0, fold: 0.3, curl: 0.2, colour: mix(bud, rgb("#6b48bd"), 0.45), wind }); }
  }
}

/** Stand-in materials. Textures come with a style. */
export const plain = {
  stems: (bark: string) => new THREE.MeshStandardMaterial({ name: `vegetation-${bark}`, vertexColors: true, roughness: 0.95, metalness: 0 }),
  leaves: () => new THREE.MeshStandardMaterial({ name: "vegetation-leaves", vertexColors: true, roughness: 0.6, metalness: 0, side: THREE.DoubleSide, alphaTest: 0.5 }),
};
/** Meshes `stems` and `leaves` of one plant. `userData.growth` lists how many indices belong to a younger age. */
export function climberMesh(climber: Climber, options: ClimberMeshOptions = {}) {
  const { age = climber.age, level = 0, season = "summer" } = options, group = new THREE.Group();
  group.name = climber.name;
  const parts: [string, ReturnType<typeof stems>, THREE.Material][] = [["stems", stems(climber, age, level), plain.stems(climber.species.stem.bark)]];
  if (options.leaves !== false) parts.push(["leaves", foliage(climber, age, level, season), plain.leaves()]);
  const growth: Record<string, number[]> = {};
  for (const [name, { sheet, when }, material] of parts) {
    if (!sheet.index.length) continue;
    const mesh = new THREE.Mesh(sheet.geometry(), material);
    mesh.name = `${climber.name}-${name}`;
    if (name === "leaves") { mesh.userData.foliage = true; material.userData.leaf = true; }
    group.add(mesh);
    // How many indices a plant of each tenth of this age has.
    growth[name] = Array.from({ length: 11 }, (_, tenth) => { let n = 0; for (let i = 0; i < when.length && when[i] < (tenth / 10) * age; i += 2) n = when[i + 1]; return tenth === 10 ? sheet.index.length : n; });
  }
  group.userData.growth = growth;
  return group;
}
