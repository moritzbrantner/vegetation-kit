import { expect, test } from "bun:test";
import * as THREE from "three";
import { type Climber, findRoots, grow, LIFT, REACH } from "../src/climber.ts";
import { Host } from "../src/host.ts";
import { SPECIES, type SpeciesName } from "../src/species.ts";

const box = (w: number, h: number, d: number, x: number, y: number, z: number, turn = 0) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d)); m.position.set(x, y + h / 2, z); m.rotation.y = turn; return m; };
const names = Object.keys(SPECIES) as SpeciesName[];
/** Very different hosts: flat with corners, stacked and overlapping, round, and free-form with holes. */
const hosts: Record<string, () => THREE.Object3D[]> = {
  arch: () => [box(0.7, 2.6, 0.6, -1.3, 0, 0), box(0.7, 2.6, 0.6, 1.3, 0, 0), box(3.6, 0.6, 0.66, 0, 2.55, 0)],
  crates: () => [box(1, 1, 1, 0, 0, 0, 0.2), box(0.9, 0.9, 0.9, 1.05, 0, 0.1, -0.3), box(0.8, 0.8, 0.8, 0.4, 0.98, 0, 0.6), box(0.4, 0.4, 0.4, 0.45, 1.75, 0.05, 0.1)],
  trunk: () => [new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.34, 3.4, 14, 8).translate(0, 1.7, 0))],
  knot: () => [new THREE.Mesh(new THREE.TorusKnotGeometry(0.7, 0.24, 90, 14).translate(0, 1.2, 0))],
};
const cache = new Map<string, { host: Host; plant: Climber }>();
function grown(hostName: string, species: SpeciesName) {
  const key = `${hostName}/${species}`;
  let made = cache.get(key);
  if (!made) {
    const host = new Host(hosts[hostName]()), where = SPECIES[species].climb >= 0 ? "foot" : "crown";
    cache.set(key, made = { host, plant: grow(host, { species, seed: 4, roots: findRoots(host, where, 3, 4), age: species === "ivy" ? 0.4 : 0.6, floor: 0 }) });
  }
  return made;
}

for (const hostName of Object.keys(hosts)) for (const species of names) test(`${species} clings to the ${hostName} and never passes through it`, () => {
  const { host, plant } = grown(hostName, species);
  expect(plant.nodes.length).toBeGreaterThan(80);
  let farthest = 0, crossings = 0;
  for (const node of plant.nodes) {
    if (node.attached) farthest = Math.max(farthest, host.nearest(node.point)!.distance);
    if (node.parent >= 0 && !host.clear(plant.nodes[node.parent].point, node.point)) crossings++;
  }
  expect({ held: farthest <= REACH + 1e-4, crossings }).toEqual({ held: true, crossings: 0 });
}, 20_000);
test("leaves start outside the host and end outside it", () => {
  for (const hostName of Object.keys(hosts)) {
    const { host, plant } = grown(hostName, "ivy");
    expect(plant.leaves.length).toBeGreaterThan(200);
    expect(plant.leaves.filter((l) => !host.clear(l.foot, l.base) || !host.clear(l.base, l.tip)).length).toBe(0);
  }
});
test("the same seed grows the same plant and another seed another", () => {
  const host = new Host(hosts.arch()), roots = findRoots(host, "foot", 2, 1), of = (seed: number) => JSON.stringify(grow(host, { species: "ivy", seed, roots, age: 0.3 }).nodes.map((n) => n.point.toArray()));
  expect(of(1)).toBe(of(1));
  expect(of(1)).not.toBe(of(2));
});
test("a young plant is the start of the older one", () => {
  for (const species of names) {
    const host = new Host(hosts.arch()), roots = findRoots(host, SPECIES[species].climb >= 0 ? "foot" : "crown", 2, 7), young = grow(host, { species, seed: 7, roots, age: 0.35 }), old = grow(host, { species, seed: 7, roots, age: 0.6 });
    expect(old.nodes.length).toBeGreaterThan(young.nodes.length);
    young.nodes.forEach((node, i) => { expect(node.point.distanceTo(old.nodes[i].point)).toBe(0); expect(node.parent).toBe(old.nodes[i].parent); expect(node.born).toBe(old.nodes[i].born); });
    const sites = new Set(old.leaves.map((l) => `${l.node}/${l.tip.toArray()}`));
    expect(young.leaves.every((l) => sites.has(`${l.node}/${l.tip.toArray()}`))).toBe(true);
  }
});
test("climbers go up, roots and curtains go down", () => {
  const height = (name: SpeciesName) => { const { plant } = grown("arch", name), start = plant.roots.reduce((n, r) => n + r.y, 0) / plant.roots.length; return plant.nodes.reduce((n, node) => n + node.point.y, 0) / plant.nodes.length - start; };
  expect(height("ivy")).toBeGreaterThan(0.3);
  expect(height("wisteria")).toBeGreaterThan(0.5);
  expect(height("curtain")).toBeLessThan(-0.05);
  expect(height("fig")).toBeLessThan(-0.3);
});
test("a stem rounds an edge", () => {
  const host = new Host(box(1, 1, 1, 0, 0, 0)), plant = grow(host, { species: "ivy", seed: 2, roots: [{ point: new THREE.Vector3(0, 0.6, 0.52) }], age: 1 });
  expect(plant.nodes.some((n) => n.attached && n.normal.y > 0.95)).toBe(true);
});
test("a stem bridges a gap within its reach and not a wider one", () => {
  const over = (gap: number) => { const host = new Host([box(1.2, 0.8, 0.5, 0, 0, 0), box(1.2, 1.4, 0.5, 0, 0.8 + gap, 0)]); return grow(host, { species: "ivy", seed: 3, roots: [{ point: new THREE.Vector3(0, 0.1, 0.26) }, { point: new THREE.Vector3(0.3, 0.1, 0.26) }], age: 1 }).nodes.some((n) => n.attached && n.point.y > 0.8 + gap + 0.1); };
  expect(over(0.12)).toBe(true);
  expect(over(0.6)).toBe(false);
});
test("curtains hang free below an edge, no farther than their species allows", () => {
  const { plant } = grown("arch", "curtain"), free = Math.max(...plant.nodes.map((n) => n.free));
  expect(free).toBeGreaterThan(0.5);
  expect(free).toBeLessThan(SPECIES.curtain.hang + SPECIES.curtain.step * 2);
});
test("shoots keep apart: hardly any stem runs along another", () => {
  const { plant } = grown("arch", "creeper");
  let close = 0;
  for (const node of plant.nodes) if (plant.nodes.some((other) => other.shoot !== node.shoot && Math.abs(other.born - node.born) > 0.05 && other.point.distanceTo(node.point) < LIFT)) close++;
  expect(close / plant.nodes.length).toBeLessThan(0.08);
});
