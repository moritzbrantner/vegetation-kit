import { expect, test } from "bun:test";
import * as THREE from "three";
import { boughs, bush, BUSHES, carpet, cell, cellAt, CELLS, type Climber, climberMesh, climberWind, coat, community, displace, dress, dressClimber, findRoots, Finishes, ground, grow, Host, islands, litter, type Member, placement, plant, type Range, SPECIES, type SpeciesName, SPRAY_MATERIAL, SPRAYS, sward, thickness, tree as leafyTree, TREES, treeWind, valley, windMargin, windWeights } from "../src/index.ts";

const wall = () => new THREE.Mesh(new THREE.BoxGeometry(2.4, 2, 0.4).translate(0, 1, 0)), host = new Host(wall());
const climbers = new Map<string, Climber>();
const climber = (species: SpeciesName, seed = 3) => { const key = `${species}/${seed}`; let made = climbers.get(key); if (!made) climbers.set(key, made = grow(host, { species, seed, roots: findRoots(host, SPECIES[species].climb >= 0 ? "foot" : "crown", 2, seed), age: 0.6, vigour: 0.7, floor: 0 })); return made; };
const triangles = (o: THREE.Object3D) => { let n = 0; o.traverse((m) => { if ((m as THREE.Mesh).isMesh) { const g = (m as THREE.Mesh).geometry; n += (g.index?.count ?? g.attributes.position.count) / 3; } }); return n; };
const meshes = (o: THREE.Object3D) => { const list: THREE.Mesh[] = []; o.traverse((m) => { if ((m as THREE.Mesh).isMesh) list.push(m as THREE.Mesh); }); return list; };
const finite = (o: THREE.Object3D) => meshes(o).every((m) => Object.values(m.geometry.attributes).every((a) => (a.array as Float32Array).every(Number.isFinite)));

// ---- Climber meshes ----
test("a stem is as thick as what it feeds, and never thinner than its branches", () => {
  const plant = climber("wisteria"), { radius } = thickness(plant, 0.6);
  plant.nodes.forEach((node, i) => { if (node.parent >= 0) expect(radius[node.parent]).toBeGreaterThanOrEqual(radius[i] - 1e-6); });
  expect(thickness(plant, 0.6).radius[0]).toBeGreaterThan(thickness(plant, 0.3).radius[0] * 1.2);
});
test("every level is lighter, whole and complete", () => {
  for (const species of Object.keys(SPECIES) as SpeciesName[]) {
    const levels = ([0, 1, 2] as const).map((level) => climberMesh(climber(species), { level }));
    expect(levels.every(finite)).toBe(true);
    expect(triangles(levels[1])).toBeLessThan(triangles(levels[0]) * 0.7);
    expect(triangles(levels[2])).toBeLessThan(triangles(levels[1]) * 0.7);
    for (const mesh of levels.flatMap(meshes)) { const { position } = mesh.geometry.attributes; for (const i of mesh.geometry.index!.array) if (i >= position.count) throw new Error(`${mesh.name} has a loose index`); }
  }
});
test("the growth table of the leaves belongs to the same plant at that age", () => {
  const old = climberMesh(climber("ivy")), young = climberMesh(climber("ivy"), { age: 0.3 }), { leaves } = old.userData.growth as { leaves: number[] };
  // Small leaves have no stalk of their own yet, so the count is close and not equal.
  const count = (young.children.find((c) => c.name === "ivy-leaves") as THREE.Mesh).geometry.index!.count;
  expect(Math.abs(leaves[5] - count) / count).toBeLessThan(0.1);
  expect([...leaves].sort((a, b) => a - b)).toEqual(leaves);
});
test("leaves face outwards", () => {
  const plant = climber("creeper"), facing = plant.leaves.filter((l) => l.normal.dot(plant.nodes[l.node].normal) > 0).length;
  expect(facing / plant.leaves.length).toBeGreaterThan(0.95);
});
test("plants that lose their leaves are bare in winter, evergreens are not", () => {
  const leaves = (s: SpeciesName, season: "summer" | "winter") => triangles(climberMesh(climber(s), { season })) - triangles(climberMesh(climber(s), { season, leaves: false }));
  expect(leaves("creeper", "winter")).toBeLessThan(leaves("creeper", "summer") * 0.1);
  expect(leaves("ivy", "winter")).toBe(leaves("ivy", "summer"));
});
test("atlas cells keep to the atlas and do not overlap", () => {
  const taken = new Set<string>();
  for (const [name, { width, height, at }] of Object.entries(CELLS)) at.forEach(([x, y], i) => {
    for (let a = 0; a < width; a++) for (let b = 0; b < height; b++) { const key = `${x + a},${y + b}`; expect(taken.has(key)).toBe(false); taken.add(key); }
    const { u0, u1, v0, v1 } = cell(name as keyof typeof CELLS, i);
    expect(u0 >= 0 && u1 <= 1 && v1 >= 0 && v0 <= 1 && u0 < u1 && v1 < v0).toBe(true);
  });
});

// ---- Wind ----
const gale = { direction: [1, 0] as [number, number], strength: 1, gustStrength: 0.6, gustSpacing: 12, gustSpeed: 6 };
test("stems that hold on stay still in a gale, free ends move, and nothing leaves its margin", () => {
  const plant = climber("curtain"), wind = climberWind(3), mesh = climberMesh(plant).children.find((c) => c.name === "curtain-stems") as THREE.Mesh, { position, normal, _wind } = mesh.geometry.attributes, p = new THREE.Vector3(), n = new THREE.Vector3(), origin = new THREE.Vector3();
  let still = 0, free = 0;
  for (let i = 0; i < position.count; i += 3) for (const time of [0.3, 1.7, 4.1]) {
    const moved = displace(gale, wind, time, p.fromBufferAttribute(position, i), origin, n.fromBufferAttribute(normal, i), [_wind.getX(i), _wind.getY(i), _wind.getZ(i)]).distanceTo(p);
    expect(moved).toBeLessThanOrEqual(windMargin(wind) + 1e-6);
    if (_wind.getX(i) === 0) still = Math.max(still, moved); else free = Math.max(free, moved);
  }
  expect(still).toBeLessThan(1e-6);
  expect(free).toBeGreaterThan(0.02);
});
test("a tree bends at the top and stands at the root", () => {
  const wind = treeWind(10), at = (y: number) => displace(gale, wind, 2, new THREE.Vector3(0, y, 0), new THREE.Vector3(), new THREE.Vector3(1, 0, 0), [0, 0, 0]).distanceTo(new THREE.Vector3(0, y, 0));
  expect(at(0)).toBe(0);
  expect(at(10)).toBeGreaterThan(at(5) * 2);
  expect(displace({ ...gale, strength: 0 }, wind, 2, new THREE.Vector3(1, 9, 0), new THREE.Vector3(), new THREE.Vector3(), [1, 1, 0]).x).toBe(1);
});
test("plants without weights get them: none at the foot, one phase for each shoot", () => {
  const a = new THREE.PlaneGeometry(0.1, 1, 1, 4).translate(0, 0.5, 0), b = a.clone().translate(1, 0, 0), group = new THREE.Group();
  group.add(new THREE.Mesh(a, new THREE.MeshStandardMaterial({ alphaTest: 0.5 })), new THREE.Mesh(b, new THREE.MeshStandardMaterial()));
  windWeights(group, { height: 1 });
  for (const mesh of meshes(group)) { const { position, _wind } = mesh.geometry.attributes; expect(new Set(islands(mesh.geometry)).size).toBe(1); for (let i = 0; i < position.count; i++) { if (position.getY(i) === 0) expect(_wind.getX(i)).toBe(0); expect(_wind.getZ(i)).toBe(_wind.getZ(0)); } }
});

// ---- Coats ----
const steps = new Host([new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0)), new THREE.Mesh(new THREE.BoxGeometry(1, 0.4, 1).translate(1.2, 0.2, 0))], { sun: new THREE.Vector3(1, 0.6, 0) });
const cover = (mesh: THREE.Mesh, accept: (p: THREE.Vector3, n: THREE.Vector3) => boolean) => { const { position, normal, color } = mesh.geometry.attributes, p = new THREE.Vector3(), n = new THREE.Vector3(); let sum = 0; for (let i = 0; i < position.count; i++) if (accept(p.fromBufferAttribute(position, i), n.fromBufferAttribute(normal, i))) sum += color.getW(i); return sum; };
test("snow lies on top, moss prefers the shaded side, and both hug the host", () => {
  const snow = coat(steps, "snow", { amount: 1 }), moss = coat(steps, "moss", { amount: 0.62, floor: 0 });
  const { position } = snow.geometry.attributes, p = new THREE.Vector3();
  for (let i = 0; i < position.count; i++) expect(steps.nearest(p.fromBufferAttribute(position, i))!.distance).toBeLessThan(0.12);
  expect(cover(snow, (q) => q.y > 0.95 || (q.x > 0.6 && q.y > 0.35))).toBeGreaterThan(cover(snow, (q) => q.y < 0.3) * 20);
  const ball = new Host(new THREE.Mesh(new THREE.SphereGeometry(1, 24, 16)), { sun: new THREE.Vector3(1, 0.6, 0) }), round = coat(ball, "moss", { amount: 0.6, floor: -9 });
  expect(cover(round, (q) => q.x < -0.3)).toBeGreaterThan(cover(round, (q) => q.x > 0.3) * 1.3);
  expect(finite(snow) && finite(moss)).toBe(true);
});
test("a coat has no holes: inside it every edge has two triangles", () => {
  const { geometry } = coat(new Host(new THREE.Mesh(new THREE.SphereGeometry(1, 14, 9))), "moss", { amount: 1, floor: -9, detail: 0.2 }), edges = new Map<string, number>(), { position, color } = geometry.attributes, id = (i: number) => [position.getX(i), position.getY(i), position.getZ(i)].map((v) => Math.round(v * 1e4)).join();
  for (let k = 0; k < geometry.index!.count; k += 3) for (let e = 0; e < 3; e++) { const a = geometry.index!.getX(k + e), b = geometry.index!.getX(k + ((e + 1) % 3)); if (color.getW(a) < 0.95 || color.getW(b) < 0.95) continue; const key = [id(a), id(b)].sort().join("|"); edges.set(key, (edges.get(key) ?? 0) + 1); }
  const alone = [...edges.values()].filter((n) => n !== 2).length;
  expect(edges.size).toBeGreaterThan(300);
  expect(alone / edges.size).toBeLessThan(0.02);
});
test("more moss is more moss, and none is none", () => {
  const amount = (a: number) => cover(coat(steps, "moss", { amount: a, floor: 0 }), () => true);
  expect(amount(0)).toBe(0);
  expect(amount(0.8)).toBeGreaterThan(amount(0.45) * 1.2);
});
test("fallen leaves lie on something level", () => {
  const { position } = litter(steps, { count: 60, seed: 1 }).geometry.attributes, p = new THREE.Vector3();
  expect(position.count).toBeGreaterThan(400);
  for (let i = 0; i < position.count; i++) expect(steps.nearest(p.fromBufferAttribute(position, i))!.distance).toBeLessThan(0.1);
});

// ---- Styles ----
function tree() {
  const group = new THREE.Group(), leaves = new THREE.MeshStandardMaterial({ name: "Test_Leaves", alphaTest: 0.5, side: THREE.DoubleSide }), geometry: number[] = [], uv: number[] = [], normal: number[] = [], index: number[] = [];
  for (let k = 0; k < 220; k++) { const a = k * 2.4, y = 2 + (k % 20) / 10, r = 0.4 + (k % 7) * 0.12, i = geometry.length / 3; for (const [u, v] of [[0, 0], [1, 0], [1, 1], [0, 1]]) { geometry.push(Math.cos(a) * r + (u - 0.5) * 0.5, y + (v - 0.5) * 0.5, Math.sin(a) * r); uv.push(u * 0.25, v * 0.25); normal.push(Math.cos(a), 0.3, Math.sin(a)); } index.push(i, i + 1, i + 2, i, i + 2, i + 3); }
  const g = new THREE.BufferGeometry().setAttribute("position", new THREE.Float32BufferAttribute(geometry, 3)).setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2)).setAttribute("normal", new THREE.Float32BufferAttribute(normal, 3)).setIndex(index);
  group.add(new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.15, 2.4, 8).translate(0, 1.2, 0), new THREE.MeshStandardMaterial({ name: "Test_Bark" })), new THREE.Mesh(g, leaves));
  group.name = "oak";
  return group;
}
const finishes = new Finishes(), wear = { finishes, seed: 1 };
test("styles differ in shape, not only in colour", () => {
  const source = tree(), before = triangles(source), [natural, storybook, painterly, ink] = (["natural", "storybook", "painterly", "ink"] as const).map((style) => dress(source, { ...wear, style, season: "summer" }));
  expect(triangles(source)).toBe(before);
  // Storybook leaves are solid: nothing is cut out of a texture.
  expect(meshes(storybook).some((m) => (m.material as THREE.Material).alphaTest > 0)).toBe(false);
  expect(meshes(ink).filter((m) => m.userData.line).length).toBe(1);
  const width = (o: THREE.Object3D) => new THREE.Box3().setFromObject(meshes(o).find((m) => m.userData.foliage)!).getSize(new THREE.Vector3()).x;
  expect(width(painterly)).toBeGreaterThan(width(natural));
  expect([natural, storybook, painterly, ink].every(finite)).toBe(true);
});
test("a tree loses its leaves by season, an evergreen keeps them", () => {
  const count = (season: "summer" | "autumn" | "winter", evergreen: boolean) => { const leaf = meshes(dress(tree(), { ...wear, style: "natural", season, evergreen })).find((m) => m.userData.foliage); return leaf ? triangles(leaf) : 0; };
  expect(count("autumn", false)).toBeLessThan(count("summer", false));
  expect(count("winter", false)).toBeLessThan(count("summer", false) * 0.12);
  expect(count("winter", true)).toBe(count("summer", true));
});
test("climbers wear every style and season and keep their wind", () => {
  for (const style of ["natural", "storybook", "painterly", "ink"] as const) for (const season of ["spring", "autumn"] as const) {
    const made = dressClimber(climber("wisteria"), { ...wear, style, season });
    expect(finite(made)).toBe(true);
    expect(meshes(made).every((m) => m.geometry.attributes._wind)).toBe(true);
  }
});

// ---- Planting ----
const any: Range = [-9, -8, 8, 9], member = (title: string, rest: Partial<Member>): Member => ({ keys: [title], title, layer: "herb", radius: 0.3, density: 60, scale: [0.8, 1.2], slope: [-9, -8, 88, 90], light: any, moisture: any, ...rest });
const land = ground(20, valley(2), { segments: 60 }), field = new Host(land.mesh);
test("neighbours of one layer keep their distance", () => {
  const plan = plant(field, { seed: 1, members: [member("fern", {}), member("tree", { layer: "tree", radius: 1.5, density: 6 })], area: [-9, -9, 9, 9] });
  expect(plan.length).toBeGreaterThan(60);
  for (const a of plan) for (const b of plan) if (a !== b && a.member === b.member) { const r = a.member ? 1.5 : 0.3; expect(Math.hypot(a.position[0] - b.position[0], a.position[2] - b.position[2])).toBeGreaterThanOrEqual((a.scale + b.scale) * r * 0.84); }
});
test("each species keeps to its slope and to its water, and stands on the ground", () => {
  const plan = plant(field, { seed: 2, members: [member("reed", { moisture: [0.7, 0.75, 2, 3] }), member("thyme", { moisture: [-1, 0, 0.35, 0.4] }), member("flat", { slope: [-1, 0, 8, 12] })], area: [-9, -9, 9, 9], water: 0 }), mean = (id: number) => { const l = plan.filter((p) => p.member === id); expect(l.length).toBeGreaterThan(3); return l.reduce((n, p) => n + p.position[1], 0) / l.length; };
  expect(mean(0)).toBeLessThan(mean(1) - 0.5);
  for (const p of plan) { expect(p.position[1]).toBeGreaterThanOrEqual(-0.05); expect(field.nearest(new THREE.Vector3(...p.position))!.distance).toBeLessThan(0.01); }
  for (const p of plan.filter((q) => q.member === 2)) { const n = field.nearest(new THREE.Vector3(...p.position).add(new THREE.Vector3(0, 0.01, 0)))!.normal; expect(THREE.MathUtils.radToDeg(Math.acos(n.y))).toBeLessThan(17); }
});
test("the same seed plants the same place, and a kept-out way stays free", () => {
  const options = { seed: 5, members: [member("fern", {})], area: [-9, -9, 9, 9] as [number, number, number, number], keepOut: (x: number) => Math.abs(x) < 1 };
  expect(plant(field, options)).toEqual(plant(field, options));
  expect(plant(field, options).every((p) => Math.abs(p.position[0]) >= 1)).toBe(true);
  expect(placement(plant(field, options)[0]).determinant()).toBeGreaterThan(0);
});
test("the community finds its pieces by key and leaves out what is missing", () => {
  expect(community(["scan.fern-1", "scan.fern-2"]).map((m) => m.title)).toEqual(["Ferns"]);
});

test("grass is the same for the same seed, stands on the ground, and thins out in winter", () => {
  const a = sward({ seed: 4 }), b = sward({ seed: 4 }), other = sward({ seed: 5 }), { position, normal, _wind } = a.geometry.attributes;
  expect([...position.array]).toEqual([...b.geometry.attributes.position.array]);
  expect([...position.array]).not.toEqual([...other.geometry.attributes.position.array]);
  let low = Infinity, high = 0;
  for (let i = 0; i < position.count; i++) {
    low = Math.min(low, position.getY(i)); high = Math.max(high, position.getY(i));
    if (position.getY(i) === 0) expect(_wind.getX(i) + _wind.getY(i)).toBe(0);
    expect(normal.getY(i)).toBeGreaterThan(0.5);
  }
  expect(low).toBe(0); expect(high).toBeLessThan(0.31); expect(high).toBeGreaterThan(0.15);
  expect(triangles(sward({ seed: 4, season: "winter" }))).toBeLessThan(triangles(a) * 0.6);
  expect(triangles(sward({ seed: 4, blades: 60, joints: 2 }))).toBeLessThan(triangles(a) * 0.2);
});
test("a carpet follows the slope and leaves out what the place forbids", () => {
  const land = ground(12, (x) => x * 0.3, { segments: 24 }), laid = carpet(new Host(land.mesh), [sward({ blades: 20 })], { seed: 2, area: [-5, -5, 5, 5], lush: (x) => (x > 0 ? 1 : 0) }), many = laid.children[0] as THREE.InstancedMesh, m = new THREE.Matrix4(), p = new THREE.Vector3(), up = new THREE.Vector3();
  expect(many.count).toBeGreaterThan(30);
  for (let i = 0; i < many.count; i++) {
    many.getMatrixAt(i, m); p.setFromMatrixPosition(m); up.setFromMatrixColumn(m, 1).normalize();
    expect(p.x).toBeGreaterThan(0); expect(Math.abs(p.y - p.x * 0.3)).toBeLessThan(0.02); expect(up.x).toBeCloseTo(-0.287, 2);
  }
});
test("dressing reads packed and interleaved files as well as plain ones", () => {
  const box = new THREE.BoxGeometry(1, 1, 1), { position, normal } = box.attributes, rows = new Int16Array(position.count * 8);
  for (let i = 0; i < position.count; i++) { rows.set([position.getX(i), position.getY(i), position.getZ(i), 0].map((v) => v * 32767), i * 8); rows.set([normal.getX(i), normal.getY(i), normal.getZ(i), 0].map((v) => v * 32767), i * 8 + 4); }
  const packed = new THREE.InterleavedBuffer(rows, 8), geometry = new THREE.BufferGeometry().setIndex(box.index);
  geometry.setAttribute("position", new THREE.InterleavedBufferAttribute(packed, 3, 0, true) as unknown as THREE.BufferAttribute); geometry.setAttribute("normal", new THREE.InterleavedBufferAttribute(packed, 3, 4, true) as unknown as THREE.BufferAttribute);
  const stone = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ name: "stone" })), big = new THREE.Group().add(stone);
  stone.scale.setScalar(4);
  for (const style of ["natural", "storybook", "ink"] as const) {
    const bounds = new THREE.Box3().setFromObject(dress(big, { style, season: "winter", finishes: new Finishes() }));
    expect(bounds.max.x).toBeGreaterThan(1.99); expect(bounds.max.x).toBeLessThan(2.05);
  }
});

test("light levels read packed files", () => {
  const tube = new THREE.CylinderGeometry(0.4, 0.4, 4, 12, 6), twig = new THREE.CylinderGeometry(0.01, 0.01, 1, 5, 2).translate(2, 1, 0), count = tube.attributes.position.count + twig.attributes.position.count, rows = new Int16Array(count * 8), index: number[] = [];
  let row = 0;
  for (const part of [tube, twig]) { const first = row; for (let i = 0; i < part.attributes.position.count; i++, row++) for (let k = 0; k < 3; k++) { rows[row * 8 + k] = Math.round((part.attributes.position.getComponent(i, k) / 4) * 32767); rows[row * 8 + 4 + k] = Math.round(part.attributes.normal.getComponent(i, k) * 32767); } index.push(...Array.from(part.index!.array, (i) => i + first)); }
  const packed = new THREE.InterleavedBuffer(rows, 8), geometry = new THREE.BufferGeometry().setIndex(index), wood = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ name: "Greyhaven_Trees_Bark" }));
  geometry.setAttribute("position", new THREE.InterleavedBufferAttribute(packed, 3, 0, true) as unknown as THREE.BufferAttribute); geometry.setAttribute("normal", new THREE.InterleavedBufferAttribute(packed, 3, 4, true) as unknown as THREE.BufferAttribute);
  wood.scale.setScalar(4);
  const tree = new THREE.Group().add(wood), far = boughs(tree, 0.6), box = new THREE.Box3().setFromObject(far);
  // The trunk is whole, the twig is gone, and nothing has become a stray number.
  expect(box.max.y).toBeCloseTo(2, 2); expect(box.min.y).toBeCloseTo(-2, 2); expect(box.max.x).toBeCloseTo(0.4, 2);
  far.traverse((o) => { const mesh = o as THREE.Mesh; if (mesh.isMesh) expect(Array.from(mesh.geometry.attributes.position.array).every(Number.isFinite)).toBe(true); });
});

// ---- Leaves of true size ----
/** Length of the leaves on every card of a crown, in metres: the card's height times the share that one leaf has of its picture. */
function leafLengths(object: THREE.Object3D) {
  const out: { species: string; cell: number; metres: number }[] = [], a = new THREE.Vector3(), b = new THREE.Vector3();
  object.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh || (mesh.material as THREE.Material).name !== SPRAY_MATERIAL) return;
    const { position, uv } = mesh.geometry.attributes;
    for (let v = 0; v < position.count; v += 4) {
      const cell = cellAt((uv.getX(v) + uv.getX(v + 2)) / 2, (uv.getY(v) + uv.getY(v + 2)) / 2), wide = a.fromBufferAttribute(position, v).distanceTo(b.fromBufferAttribute(position, v + 1));
      for (const [species, own] of Object.entries(SPRAYS)) if (own.twigs.includes(cell) || own.bough === cell) out.push({ species, cell, metres: wide * (own.bough === cell ? own.boughShare : own.share) });
    }
  });
  return out;
}
for (const [name, plan] of Object.entries(BUSHES)) for (const level of [0, 1] as const) test(`leaves of ${name}, level ${level}, are as large as in life`, () => {
  const own = SPRAYS[plan.species], made = bush(name, { seed: 1, level }), lengths = leafLengths(made).filter((l) => l.species === plan.species), box = new THREE.Box3().setFromObject(made);
  expect(lengths.length).toBeGreaterThan(level ? 40 : 200);
  for (const { metres } of lengths) { expect(metres).toBeGreaterThanOrEqual(own.range[0]); expect(metres).toBeLessThanOrEqual(own.range[1]); }
  // It stands on the ground and is about as tall as its plan says.
  expect(box.min.y).toBeGreaterThan(-0.2); expect(box.max.y / plan.height).toBeGreaterThan(0.75); expect(box.max.y / plan.height).toBeLessThan(1.45);
});
test("a crown grows on its wood, with leaves of true size at every level", () => {
  const wood = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.2, 6, 8, 12).translate(0, 3, 0), new THREE.MeshStandardMaterial({ name: "Greyhaven_Trees_Bark" })), cards = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshStandardMaterial({ name: "Greyhaven_Trees_Leaves" })), position: number[] = [], uv: number[] = [], index: number[] = [];
  for (let k = 0; k < 24; k++) { const a = k * 2.4, x = Math.cos(a) * 0.9, z = Math.sin(a) * 0.9, y = 3.5 + k * 0.1; position.push(x - 0.6, y - 0.6, z, x + 0.6, y - 0.6, z, x + 0.6, y + 0.6, z, x - 0.6, y + 0.6, z); uv.push(0, 1, 0.25, 1, 0.25, 0.5, 0, 0.5); index.push(k * 4, k * 4 + 1, k * 4 + 2, k * 4, k * 4 + 2, k * 4 + 3); }
  cards.geometry.setAttribute("position", new THREE.Float32BufferAttribute(position, 3)); cards.geometry.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2)); cards.geometry.setIndex(index);
  const shipped = new THREE.Group().add(wood, cards);
  for (const [name, plan] of Object.entries(TREES)) {
    const own = SPRAYS[plan.species], counts = ([0, 1, 2] as const).map((level) => {
      const made = leafyTree(shipped, name, level), lengths = leafLengths(made).filter((l) => l.species === plan.species);
      expect(lengths.length).toBeGreaterThan(10);
      for (const { metres } of lengths) { expect(metres).toBeGreaterThanOrEqual(own.range[0]); expect(metres).toBeLessThanOrEqual(own.range[1]); }
      let names = ""; made.traverse((o) => { if ((o as THREE.Mesh).isMesh) names += ((o as THREE.Mesh).material as THREE.Material).name; }); expect(names).toContain("Bark"); expect(names).not.toContain("Trees_Leaves");
      return lengths.length;
    });
    expect(counts[0]).toBeGreaterThan(counts[1]); expect(counts[1]).toBeGreaterThan(counts[2]);
  }
});
test("winter takes the leaves of a hazel and leaves its stems, and holly keeps its own", () => {
  const cards = (name: string, season: "summer" | "winter") => leafLengths(dress(bush(name, { seed: 1 }), { style: "natural", season, finishes: new Finishes(), key: `bush.${name}-1` })).length;
  expect(cards("hazel", "winter")).toBeLessThan(cards("hazel", "summer") * 0.06);
  expect(cards("holly", "winter")).toBe(cards("holly", "summer"));
});
test("the planter leaves pieces out that already wear another season", () => {
  const members = community(["tree.birch", "tree.birch-3", "tree.birch.storybook-autumn", "tree.beech-young.natural-autumn", "tree.beech-young", "bush.hazel-1", "bush.hazel-1.ink-summer"]);
  expect(members.flatMap((m) => m.keys).sort()).toEqual(["bush.hazel-1", "tree.beech-young", "tree.birch", "tree.birch-3"]);
});
