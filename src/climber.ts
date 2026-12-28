// Growth along a host. Tips search their way over the surface step by step, all at the same pace, so a plant at age 0.5
// is exactly the start of the same plant at age 0.8. Every accepted step is checked against the host: a stem that would
// pass through it is not grown.
import { random, type Random } from "@moritzbrantner/asset-kit-core";
import * as THREE from "three";
import { type Contact, Host, scatter } from "./host.ts";
import { SPECIES, type Species, type SpeciesName } from "./species.ts";

/** The centre line of a young stem runs this far off the surface. */
export const LIFT = 0.007;
/** No attached node is farther than this from its host: a corner is rounded with a little air. */
export const REACH = LIFT * 2.4;

export type StemNode = {
  point: THREE.Vector3; /** Away from the host, or the last host it touched. */ normal: THREE.Vector3;
  parent: number; shoot: number; order: number;
  /** When its segment starts and ends to grow, as ages 0 to 1. */
  from: number; born: number;
  attached: boolean; /** Metres since the last hold. */ free: number; /** Metres along its shoot. */ along: number; /** Shared by everything that swings together. */ phase: number;
};
export type LeafSite = { node: number; born: number; base: THREE.Vector3; foot: THREE.Vector3; tip: THREE.Vector3; normal: THREE.Vector3; size: number; shape: number; mirrored: boolean; light: number; shade: number; free: number; phase: number };
export type BloomSite = { node: number; born: number; base: THREE.Vector3; size: number; tint: number; free: number; phase: number; normal: THREE.Vector3 };
export type Climber = { species: Species; name: SpeciesName; seed: number; age: number; nodes: StemNode[]; leaves: LeafSite[]; blooms: BloomSite[]; roots: THREE.Vector3[] };
export type Root = { point: THREE.Vector3; heading?: THREE.Vector3 };
export type GrowOptions = { species: SpeciesName | Species; seed: number; roots: Root[]; /** Up to which age to grow. */ age?: number; /** Hanging stems stop above this height. */ floor?: number; /** Scales how long it grows, not how fast. */ vigour?: number; maxNodes?: number };

type Step = { nodes: { point: THREE.Vector3; normal: THREE.Vector3; attached: boolean }[]; heading: THREE.Vector3; loose?: boolean };
type Tip = { node: number; heading: THREE.Vector3; shoot: number; order: number; start: number; end: number; along: number; rng: Random; hanging: number; limit: number; bends: number[]; tries: number; /** How often this line has started again from an older bud. */ again: number };
const UP = new THREE.Vector3(0, 1, 0), DOWN = new THREE.Vector3(0, -1, 0);
const flat = (v: THREE.Vector3, n: THREE.Vector3) => v.clone().addScaledVector(n, -v.dot(n));
const unitOr = (v: THREE.Vector3, other: THREE.Vector3) => (v.lengthSq() > 1e-8 ? v.normalize() : other.clone());

/** Stems already there, to keep new ones from piling up. */
class Crowd {
  private cells = new Map<number, number[]>();
  constructor(private nodes: StemNode[], private size: number, private step: number) {}
  private key(x: number, y: number, z: number) { return ((x + 65536) * 131072 + y + 65536) * 131072 + z; }
  add(index: number) { const { x, y, z } = this.nodes[index].point, key = this.key(Math.floor(x / this.size), Math.floor(y / this.size), Math.floor(z / this.size)); const list = this.cells.get(key); if (list) list.push(index); else this.cells.set(key, [index]); }
  /** 1 is one other stem straight through this place. A shoot does not crowd itself or the fork it came from. */
  at(point: THREE.Vector3, tip: Tip) {
    let sum = 0;
    const x = Math.floor(point.x / this.size), y = Math.floor(point.y / this.size), z = Math.floor(point.z / this.size), young = tip.along < this.size * 1.6, origin = this.nodes[tip.node];
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (let k = -1; k <= 1; k++) { const list = this.cells.get(this.key(x + i, y + j, z + k)); if (list) for (const index of list) {
      const node = this.nodes[index], d = node.point.distanceTo(point);
      if (d >= this.size || (node.shoot === tip.shoot && tip.along - node.along < this.size * 2.5) || (young && node.point.distanceTo(origin.point) < this.size * 1.4)) continue;
      sum += 1 - d / this.size;
    } }
    return (sum * this.step) / this.size;
  }
}

const contact = (hit: Contact) => ({ point: hit.point.clone().addScaledVector(hit.normal, LIFT), normal: hit.normal.clone(), attached: true });

/** One step of `length` along `d` from a held point, or nothing if the surface offers none. */
function crawl(host: Host, p: THREE.Vector3, n: THREE.Vector3, d: THREE.Vector3, length: number, reach: number): Step | undefined {
  const fits = (list: Step["nodes"]) => {
    let from = p;
    for (const node of list) {
      if (!host.clear(from, node.point)) return false;
      const near = host.nearest(node.point, REACH);
      // Too close means a crack that the stem would vanish into.
      if ((near && near.distance < LIFT * 0.6) || (node.attached && !near)) return false;
      from = node.point;
    }
    return true;
  };
  // A face or a bump in the way: climb on to it.
  const ahead = host.cast(p, d, length + LIFT);
  if (ahead) {
    const next = contact(ahead), up = unitOr(flat(n, ahead.normal).addScaledVector(flat(d, ahead.normal), 0.5), flat(UP, ahead.normal).normalize());
    // Stop short of the inner corner, so the line does not scrape along both faces.
    if (ahead.distance > LIFT * 1.6) { const near = { point: p.clone().addScaledVector(d, ahead.distance - LIFT * 1.2), normal: n.clone().add(ahead.normal).normalize(), attached: true }, on = { ...next, point: next.point.clone().addScaledVector(up, LIFT * 1.5) }; const again = host.nearest(on.point, REACH); if (again) { const list = [near, { point: again.point.clone().addScaledVector(again.normal, LIFT), normal: again.normal, attached: true }]; if (fits(list)) return { nodes: list, heading: up }; } }
    const list = [{ ...next, point: next.point.clone().addScaledVector(up, length * 0.4) }], held = host.nearest(list[0].point, REACH * 2);
    if (held) { list[0] = contact(held); if (fits(list)) return { nodes: list, heading: unitOr(flat(up, held.normal), up) }; }
    return undefined;
  }
  const over = p.clone().addScaledVector(d, length), inward = n.clone().negate();
  const below = host.cast(over, inward, LIFT + length * 0.95);
  if (below) { const list = [contact(below)]; if (fits(list)) return { nodes: list, heading: unitOr(flat(d, below.normal), d) }; }
  // A gap: reach for the same surface farther on, or for whatever stands across it.
  for (let far = length * 1.5; far <= reach; far += length * 0.7) {
    const at = p.clone().addScaledVector(d, far), hit = host.cast(at, inward, LIFT + length * 0.8);
    if (!hit || hit.normal.dot(n) < 0.35) continue;
    const list = [{ point: p.clone().lerp(hit.point.clone().addScaledVector(hit.normal, LIFT), 0.5).addScaledVector(n, LIFT * 0.5), normal: n.clone(), attached: false }, contact(hit)];
    if (fits(list)) return { nodes: list, heading: unitOr(flat(d, hit.normal), d) };
  }
  const across = host.cast(p, d, reach);
  if (across && across.normal.dot(d) < -0.25) {
    const list = [{ point: p.clone().lerp(across.point, 0.5), normal: n.clone(), attached: false }, contact(across)];
    if (fits(list)) return { nodes: list, heading: unitOr(flat(UP, across.normal), d) };
  }
  // The surface ends: look back at the face round the corner and lead the stem round the edge.
  for (const depth of [LIFT * 2.5, length * 0.7]) {
    const back = host.cast(over.clone().addScaledVector(inward, LIFT + depth), d.clone().negate(), length * 1.6);
    if (!back || back.normal.dot(d) < 0.1) continue;
    const edge = back.point.clone().addScaledVector(n, p.clone().sub(back.point).dot(n) - LIFT), corner = { point: edge.addScaledVector(n.clone().add(back.normal).normalize(), LIFT * 1.7), normal: n.clone().add(back.normal).normalize(), attached: true };
    const onward = unitOr(flat(inward, back.normal), DOWN), landed = host.nearest(back.point.clone().addScaledVector(onward, length * 0.45).addScaledVector(back.normal, LIFT), REACH);
    const list = [corner, landed ? contact(landed) : contact(back)];
    if (fits(list)) return { nodes: list, heading: onward };
    if (fits([corner, contact(back)])) return { nodes: [corner, contact(back)], heading: onward };
  }
  return undefined;
}

/** Whether a tip going this way would soon leave the surface. */
function brink(host: Host, p: THREE.Vector3, n: THREE.Vector3, d: THREE.Vector3, length: number) {
  const out = p.clone().addScaledVector(d, length * 1.2);
  return host.clear(p, out) && !host.cast(out, n.clone().negate(), length * 2) && host.clear(out, out.clone().addScaledVector(DOWN, 0.35));
}

export function grow(host: Host, options: GrowOptions): Climber {
  const { seed, roots, age = 1, floor = -Infinity, vigour = 1, maxNodes = 30000 } = options;
  const name = (typeof options.species === "string" ? options.species : Object.entries(SPECIES).find(([, s]) => s === options.species)?.[0] ?? "ivy") as SpeciesName, species = typeof options.species === "string" ? SPECIES[options.species] : options.species;
  const { step, branch } = species, rounds = Math.round(species.rounds * vigour), nodes: StemNode[] = [], tips: Tip[] = [], crowd = new Crowd(nodes, species.crowd, step);
  let shoots = 0;
  const sprout = (node: number, heading: THREE.Vector3, order: number, start: number, hanging = 0, again = 0, stop?: number) => {
    const id = shoots++, rng = random(`${seed}/${name}/${id}`);
    tips.push({ node, heading, shoot: id, order, start, end: stop ?? start + rounds * (order === 0 ? 1 : rng.range(0.28, 0.85) * Math.pow(0.86, order)), along: 0, rng, hanging, limit: species.hang * rng.range(0.35, 1), bends: Array.from({ length: 8 }, () => rng.range(0, 7)), tries: 0, again });
  };
  const add = (node: Omit<StemNode, "phase">) => {
    const parent = nodes[node.parent], phase = parent && parent.free > 0 && node.free > 0 ? parent.phase : random(`${seed}/phase/${nodes.length}`)() * 0.98;
    nodes.push({ ...node, phase });
    crowd.add(nodes.length - 1);
    return nodes.length - 1;
  };
  const held: THREE.Vector3[] = [];
  roots.forEach((root, i) => {
    const hit = host.nearest(root.point);
    if (!hit) return;
    const { point, normal } = contact(hit), index = add({ point, normal, parent: -1, shoot: shoots, order: 0, from: 0, born: 0, attached: true, free: 0, along: 0 }), rng = random(`${seed}/root/${i}`);
    held.push(point.clone());
    const wish = root.heading?.clone() ?? UP.clone().multiplyScalar(species.climb >= 0 ? 1 : -1).add(new THREE.Vector3(rng.range(-0.5, 0.5), 0, rng.range(-0.5, 0.5)));
    sprout(index, unitOr(flat(wish, normal), flat(new THREE.Vector3(1, 0.1, 0.3), normal).normalize()), 0, Math.floor(rng.range(0, 5)));
  });

  // A leader that is stopped wakes an older bud on the way back to its root, so one bad corner does not end a plant.
  const wake = (tip: Tip, round: number) => {
    tip.tries = 9;
    if (tip.order > 1 || tip.again > 9 || round > tip.end - 8) return;
    let index = tip.node;
    for (let back = 3 + tip.rng.int(0, 14); back > 0 && nodes[index].parent >= 0; back--) index = nodes[index].parent;
    while (!nodes[index].attached && nodes[index].parent >= 0) index = nodes[index].parent;
    const bud = nodes[index], along = bud.parent >= 0 ? bud.point.clone().sub(nodes[bud.parent].point) : tip.heading.clone();
    sprout(index, unitOr(flat(along.normalize().addScaledVector(UP, species.climb * 0.4), bud.normal), tip.heading).applyAxisAngle(bud.normal, (tip.rng() < 0.5 ? -1 : 1) * tip.rng.range(0.5, 1.5)), tip.order, round + 1 + tip.rng.int(0, 3), 0, tip.again + 1, tip.end);
  };
  const last = Math.min(rounds, Math.ceil(age * rounds - 1e-9));
  for (let round = 0; round < last && nodes.length < maxNodes; round++) {
    for (let t = 0, now = tips.length; t < now; t++) {
      const tip = tips[t];
      if (round < tip.start || round >= tip.end || tip.tries > 2) continue;
      const here = nodes[tip.node], { rng } = tip;
      let best: Step | undefined;
      if (tip.hanging > 0) best = dangle(host, here, tip, step, floor);
      else {
        let top = -Infinity;
        const sway = (angle: number) => Math.sin(tip.along * 3.1 + tip.bends[0] + angle * 2.3) * 0.6 + Math.sin(tip.along * 8.3 + tip.bends[1] - angle * 3.7) * 0.4;
        for (const angle of [0, 0.32, -0.32, 0.75, -0.75, 1.3, -1.3]) {
          const d = tip.heading.clone().applyAxisAngle(here.normal, angle), next = crawl(host, here.point, here.normal, d, step, species.reach);
          if (!next) continue;
          const end = next.nodes.at(-1)!, density = crowd.at(end.point, tip);
          if (density > species.limit || end.point.y < floor) continue;
          const score = species.keep * Math.cos(angle) + (species.climb * (end.point.y - here.point.y)) / step + species.light * (host.sky(end.point, end.normal) + 0.6 * host.sunlight(end.point, end.normal)) + species.ledge * Math.max(0, end.normal.y) - species.avoid * density + species.wander * sway(angle);
          if (score > top) { top = score; best = next; }
        }
        // At an edge a tip may let go and hang.
        if (rng() < species.trail && here.normal.y > -0.4 && tip.along > step * 3) {
          const out = [tip.heading, tip.heading.clone().applyAxisAngle(here.normal, 0.8), tip.heading.clone().applyAxisAngle(here.normal, -0.8)].find((d) => d.y < 0.75 && brink(host, here.point, here.normal, d, step));
          if (out) { const point = here.point.clone().addScaledVector(out, step * 0.9).addScaledVector(DOWN, step * 0.15); if (host.clear(here.point, point)) best = { nodes: [{ point, normal: out.clone(), attached: false }], heading: out.clone().multiplyScalar(0.7).add(DOWN.clone().multiplyScalar(0.5)).normalize(), loose: true }; }
        }
        if (!best) {
          // Nothing to hold: hang if there is room, else wait for a better round.
          const point = here.point.clone().addScaledVector(tip.heading, step * 0.8).addScaledVector(DOWN, step * 0.3);
          if (here.normal.y > -0.2 && brink(host, here.point, here.normal, tip.heading, step) && host.clear(here.point, point)) best = { nodes: [{ point, normal: tip.heading.clone(), attached: false }], heading: tip.heading.clone().add(DOWN).normalize(), loose: true };
          else { tip.heading.applyAxisAngle(here.normal, rng.range(-1.4, 1.4)); if (++tip.tries > 2) wake(tip, round); continue; }
        }
      }
      if (!best) { wake(tip, round); continue; }
      let index = tip.node;
      best.nodes.forEach((next, i) => {
        const parent = nodes[index], length = parent.point.distanceTo(next.point), total = best!.nodes.length;
        tip.along += length;
        index = add({ point: next.point, normal: next.normal, parent: index, shoot: tip.shoot, order: tip.order, from: (round + i / total) / rounds, born: (round + (i + 1) / total) / rounds, attached: next.attached, free: next.attached ? 0 : parent.free + length, along: tip.along });
      });
      const end = nodes[index];
      tip.node = index;
      tip.heading = best.heading;
      tip.hanging = end.attached ? 0 : end.free;
      if (!end.attached && !best.loose && tip.hanging <= 0) tip.hanging = step;
      if (tip.hanging > tip.limit) wake(tip, round);
      if (tip.order < branch.orders && rng() < branch.chance * step * (end.attached ? 1 : 0.35)) {
        const side = rng() < 0.5 ? -1 : 1, axis = end.attached ? end.normal : unitOr(new THREE.Vector3(rng.range(-1, 1), 0, rng.range(-1, 1)), UP);
        sprout(index, tip.heading.clone().applyAxisAngle(axis, side * rng.range(...branch.angle)), tip.order + 1, round + 1 + rng.int(...branch.delay), tip.hanging);
      }
    }
  }
  const climber: Climber = { species, name, seed, age, nodes, leaves: [], blooms: [], roots: held };
  dress(host, climber);
  return climber;
}

/** Free fall with a little life in it. It takes hold again where it lands. */
function dangle(host: Host, here: StemNode, tip: Tip, step: number, floor: number): Step | undefined {
  const swing = new THREE.Vector3(Math.sin(tip.along * 5 + tip.bends[2]), 0, Math.sin(tip.along * 4.1 + tip.bends[3])).multiplyScalar(0.13);
  let d = tip.heading.clone().multiplyScalar(0.72).addScaledVector(DOWN, 0.42).add(swing.multiplyScalar(Math.min(1, tip.hanging * 2))).normalize();
  for (let turn = 0; turn < 3; turn++) {
    const next = here.point.clone().addScaledVector(d, step), hit = host.cast(here.point, d, step + LIFT * 3);
    if (!hit) {
      if (next.y < floor + 0.04) return undefined;
      const near = host.nearest(next, LIFT * 3);
      if (!near) return { nodes: [{ point: next, normal: unitOr(flat(here.normal, d), new THREE.Vector3(1, 0, 0)), attached: false }], heading: d };
      d = d.addScaledVector(near.normal, 0.5).normalize();
      continue;
    }
    if (hit.normal.y > 0.5) { const on = contact(hit); return host.clear(here.point, on.point) ? { nodes: [on], heading: unitOr(flat(tip.heading, hit.normal), flat(new THREE.Vector3(1, 0, 0.2), hit.normal).normalize()) } : undefined; }
    d = unitOr(flat(d, hit.normal).addScaledVector(hit.normal, 0.25), DOWN);
  }
  return undefined;
}

/** Decide once where every leaf and flower will sit, so that ageing only makes them appear and grow. */
function dress(host: Host, climber: Climber) {
  const { species, nodes, seed } = climber, { leaf, bloom } = species;
  let side = 1;
  nodes.forEach((node, index) => {
    if (node.parent < 0) return;
    const rng = random(`${seed}/leaf/${index}`), parent = nodes[node.parent], length = parent.point.distanceTo(node.point), along = new THREE.Vector3().subVectors(node.point, parent.point).normalize();
    if (leaf) {
      // A share per segment that depends on this node alone, so that later growth never moves earlier leaves.
      const share = leaf.density * length, count = Math.floor(share) + (rng() < share % 1 ? 1 : 0);
      for (let k = 0; k < count; k++) {
        const t = (k + rng()) / count, foot = parent.point.clone().lerp(node.point, t);
        const out = node.attached ? node.normal.clone() : new THREE.Vector3(rng.range(-1, 1), 0.15, rng.range(-1, 1)).normalize();
        side = -side;
        const across = unitOr(new THREE.Vector3().crossVectors(along, out), new THREE.Vector3(1, 0, 0)).multiplyScalar(side), size = rng.range(...leaf.size) * (1 - 0.35 * Math.min(1, node.order / 6));
        const stalk = size * rng.range(0.25, 0.75), rise = rng.range(...leaf.lift);
        let normal = out.clone().multiplyScalar(1 - leaf.stand * 0.75).addScaledVector(UP, leaf.stand * rng.range(0.25, 0.8)).addScaledVector(host.sun, leaf.stand * 0.35).add(new THREE.Vector3(rng.range(-0.28, 0.28), rng.range(-0.2, 0.28), rng.range(-0.28, 0.28))).normalize();
        let base = foot.clone().addScaledVector(out, rise).addScaledVector(across, stalk);
        const fall = across.clone().multiplyScalar(rng.range(0.15, 0.8)).addScaledVector(DOWN, leaf.droop * rng.range(0.6, 1.2)).addScaledVector(along, 0.25);
        if (!host.clear(foot, base)) { base = foot.clone().addScaledVector(out, rise); if (!host.clear(foot, base)) continue; }
        let aim = unitOr(flat(fall, normal), flat(across, normal).normalize()), tip = base.clone().addScaledVector(aim, size);
        if (!host.clear(base, tip)) {
          const near = host.cast(base, aim, size)!;
          normal = near.normal.clone().multiplyScalar(0.8).add(normal.multiplyScalar(0.4)).normalize();
          aim = unitOr(flat(fall, near.normal).addScaledVector(near.normal, 0.35), aim);
          tip = base.clone().addScaledVector(aim, size);
          if (!host.clear(base, tip)) continue;
        }
        const light = Math.min(1, host.sky(foot, node.normal) * 0.75 + host.sunlight(foot, node.normal) * 0.5);
        climber.leaves.push({ node: index, born: node.from + (node.born - node.from) * t, base, foot, tip, normal, size, shape: rng.int(0, 63), mirrored: rng() < 0.5, light, shade: rng(), free: parent.free + (node.free - parent.free) * t, phase: node.phase });
      }
    }
    if (bloom && node.order > 0 && rng() < bloom.chance * (length / species.step) * 0.5 && (node.free > 0 || node.normal.y < 0.65)) {
      const base = node.point.clone().addScaledVector(node.normal, 0.05 + rng() * 0.09), size = rng.range(...bloom.size);
      if (host.clear(node.point, base) && (bloom.cell !== "raceme" || host.clear(base, base.clone().addScaledVector(DOWN, size))) && host.sky(node.point, node.normal) > 0.15) climber.blooms.push({ node: index, born: node.born, base, size, tint: rng.int(0, 63), free: node.free, phase: node.phase, normal: node.normal.clone() });
    }
  });
  climber.leaves.sort((x, y) => x.born - y.born);
  climber.blooms.sort((x, y) => x.born - y.born);
}

/** Places to plant: at the foot of upright faces, or on the upper edges. */
export function findRoots(host: Host, where: "foot" | "crown", count: number, seed: number | string, options: { near?: THREE.Vector3; radius?: number; /** The ground: nothing takes root below it. */ floor?: number } = {}): Root[] {
  const { near, radius = Infinity, floor = -Infinity } = options;
  const rng = random(`${seed}/roots`), { min, max } = host.bounds, low = Math.max(min.y, floor), height = max.y - low, spread = Math.hypot(max.x - min.x, max.z - min.z), chosen: Root[] = [];
  const all = scatter(host, 2600, rng).points.filter(({ point }) => point.y > floor + LIFT * 2 && (!near || point.distanceTo(near) < radius));
  const good = all.map(({ point, normal }) => {
    // A face has two sides. Take the one that sees the sky.
    const other = normal.clone().negate(), out = host.sky(point, normal) >= host.sky(point, other) ? normal : other, sky = host.sky(point, out), h = (point.y - low) / height;
    return { point: point.clone().addScaledVector(out, LIFT), score: where === "foot" ? sky * 0.5 + rng() * 0.25 - (point.y - low) * 4 - Math.abs(out.y) * 2 : h * 3 + Math.max(0, out.y) * 0.8 + sky * 0.5 + rng() * 0.35, ok: sky > 0.08 && (where === "foot" ? Math.abs(out.y) < 0.5 : out.y > 0.3) };
  }).filter((r) => r.ok).sort((p, q) => q.score - p.score);
  for (let gap = spread / Math.max(1, count); chosen.length < count && gap > 0.02; gap *= 0.7) for (const { point } of good.slice(0, Math.max(40, good.length / 4))) { if (chosen.length >= count) break; if (chosen.every((r) => r.point.distanceTo(point) > gap)) chosen.push({ point }); }
  return chosen;
}
