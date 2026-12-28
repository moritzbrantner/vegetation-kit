// A plant community over any ground: every species looks for the slope, light and moisture it likes and keeps its
// distance to others. Large plants settle first and shade the rest. The result is a plan of plain numbers, which can be
// shown as instances or written to a file for a game.
import { random } from "@moritzbrantner/asset-kit-core";
import * as THREE from "three";
import { cloud } from "./coat.ts";
import type { Host } from "./host.ts";

/** Lowest, best from, best to, highest. */
export type Range = [number, number, number, number];
export type Member = {
  /** Piece keys to choose from. */ keys: string[];
  title: string;
  /** Large plants settle first. */ layer: "tree" | "shrub" | "herb" | "cover";
  /** Room it needs, in metres. */ radius: number;
  /** Plants per 100 m² where everything suits it. */ density: number;
  scale: [number, number];
  /** Steepness in degrees, light 0 to 1, moisture 0 to 1. */
  slope: Range; light: Range; moisture: Range;
  /** Grows in patches of about this many metres. */ patch?: number;
  /** Likes to stand near another layer (positive) or away from it (negative). */ near?: Partial<Record<Member["layer"], number>>;
  /** Leans with the ground, 0 upright to 1 square to it. */ lean?: number;
  /** How far its shade reaches, in radii. */ shade?: number;
};
export type Plant = { member: number; key: string; position: [number, number, number]; normal: [number, number, number]; turn: number; scale: number; suits: number };
export type Site = { height: number; normal: THREE.Vector3; /** 0 dark, 1 open sky. */ light: number; /** 0 dry, 1 wet. */ moisture: number };
export type PlantingOptions = {
  seed: number; members: Member[]; /** Ground plan as [x0, z0, x1, z1]. */ area: [number, number, number, number];
  /** 0 to 2, times every density. */ density?: number;
  /** Shifts the whole ground, -1 to 1. */ moisture?: number; light?: number;
  /** Height of open water. The nearer, the wetter. */ water?: number;
  /** Nothing grows here: paths, floors, the tops of walls. */ keepOut?(x: number, z: number, height: number): boolean;
};
const rank = { tree: 0, shrub: 1, herb: 2, cover: 3 };
const suits = ([a, b, c, d]: Range, v: number) => (v < a || v > d ? 0 : v < b ? (v - a) / Math.max(b - a, 1e-6) : v > c ? (d - v) / Math.max(d - c, 1e-6) : 1);

/** What the ground offers at one place, or nothing where there is no ground. */
export function survey(host: Host, x: number, z: number, options: Pick<PlantingOptions, "moisture" | "light" | "water" | "seed">): Site | undefined {
  const top = host.bounds.max.y + 1, hit = host.cast(new THREE.Vector3(x, top, z), new THREE.Vector3(0, -1, 0), top - host.bounds.min.y + 1);
  if (!hit) return undefined;
  const { point, normal } = hit, sky = host.sky(point, normal), sun = host.sunlight(point, normal), rise = Math.max(1, host.bounds.max.y - host.bounds.min.y);
  // Hollows collect water: compare with the ground a few steps away.
  let hollow = 0, seen = 0;
  for (let k = 0; k < 6; k++) { const a = (k / 6) * Math.PI * 2, near = host.cast(new THREE.Vector3(x + Math.cos(a) * 1.6, top, z + Math.sin(a) * 1.6), new THREE.Vector3(0, -1, 0), top - host.bounds.min.y + 1); if (near) { hollow += near.point.y - point.y; seen++; } }
  hollow = seen ? hollow / seen : 0;
  const water = options.water ?? host.bounds.min.y, wet = Math.exp(-Math.max(0, point.y - water) / (rise * 0.22));
  const moisture = 0.18 + wet * 0.62 + Math.max(-0.2, Math.min(0.25, hollow * 1.2)) + (1 - sun) * 0.12 + (cloud(x * 0.21, 3, z * 0.21, options.seed) - 0.5) * 0.22 + (options.moisture ?? 0) * 0.5;
  return { height: point.y, normal, light: Math.min(1, Math.max(0, sky * 0.55 + sun * 0.6 + (options.light ?? 0) * 0.5)), moisture: Math.min(1, Math.max(0, moisture)) };
}

/** Settle a community. The same seed always gives the same plan. */
export function plant(host: Host, options: PlantingOptions): Plant[] {
  const { seed, members, area: [x0, z0, x1, z1], density = 1, water = -Infinity, keepOut } = options, size = (x1 - x0) * (z1 - z0), plan: Plant[] = [], cell = 1.5, grid = new Map<string, number[]>(), sites = new Map<string, Site | undefined>();
  const widest = Math.max(...members.map((m) => m.radius * m.scale[1] * Math.max(1, m.shade ?? 1)));
  const site = (x: number, z: number) => { const key = `${Math.round(x / 0.35)},${Math.round(z / 0.35)}`; if (!sites.has(key)) sites.set(key, survey(host, x, z, options)); return sites.get(key); };
  const around = (x: number, z: number, reach: number, visit: (other: Plant, distance: number, member: Member) => void) => { for (let i = Math.floor((x - reach) / cell); i <= Math.floor((x + reach) / cell); i++) for (let j = Math.floor((z - reach) / cell); j <= Math.floor((z + reach) / cell); j++) for (const id of grid.get(`${i},${j}`) ?? []) { const other = plan[id], d = Math.hypot(other.position[0] - x, other.position[2] - z); if (d <= reach) visit(other, d, members[other.member]); } };
  const order = members.map((m, i) => i).sort((a, b) => rank[members[a].layer] - rank[members[b].layer] || members[b].radius - members[a].radius || a - b);
  for (const id of order) {
    const m = members[id], rng = random(`${seed}/${m.title}`), tries = Math.round((size / 100) * m.density * density * 3);
    for (let n = 0; n < tries; n++) {
      const x = x0 + rng() * (x1 - x0), z = z0 + rng() * (z1 - z0), pick = rng(), scale = rng.range(...m.scale), turn = rng.range(0, Math.PI * 2), chance = rng(), radius = m.radius * scale;
      const here = site(x, z);
      if (!here || here.height < water || keepOut?.(x, z, here.height)) continue;
      const slope = THREE.MathUtils.radToDeg(Math.acos(Math.min(1, Math.max(-1, here.normal.y))));
      let shade = 0, blocked = false, company = 0;
      around(x, z, widest + radius + 2.5, (other, d, o) => {
        const reach = o.radius * other.scale;
        // Plants of one layer share the ground. Lower layers may stand under higher ones, but not in their stems.
        if (d < (o.layer === m.layer ? (reach + radius) * 0.86 : o.layer === "tree" ? 0.35 * other.scale : reach * 0.55 + radius * 0.4)) blocked = true;
        if (o.shade) shade = Math.max(shade, (1 - smooth(reach * o.shade * 0.45, reach * o.shade, d)) * 0.62);
        const like = m.near?.[o.layer]; if (like) company += like * Math.exp(-((d / (reach + 1.4)) ** 2));
      });
      if (blocked) continue;
      const patch = m.patch ? smooth(0.42, 0.62, cloud(x / m.patch, id * 7.7, z / m.patch, seed + id)) : 1;
      const fit = suits(m.slope, slope) * suits(m.light, Math.max(0, here.light - shade)) * suits(m.moisture, here.moisture) * patch * Math.min(1.6, Math.max(0, m.near ? 0.35 + company : 1));
      if (chance * 1.15 > fit) continue;
      const { x: nx, y: ny, z: nz } = here.normal, lean = m.lean ?? 0.3, up = new THREE.Vector3(0, 1, 0).lerp(new THREE.Vector3(nx, ny, nz), lean).normalize(), exact = host.cast(new THREE.Vector3(x, host.bounds.max.y + 1, z), new THREE.Vector3(0, -1, 0), 1e3);
      const index = plan.push({ member: id, key: m.keys[Math.floor(pick * m.keys.length)], position: [x, exact?.point.y ?? here.height, z], normal: [up.x, up.y, up.z], turn, scale: scale * (0.8 + 0.2 * Math.min(1, fit)), suits: Math.min(1, fit) }) - 1;
      const key = `${Math.floor(x / cell)},${Math.floor(z / cell)}`, list = grid.get(key); if (list) list.push(index); else grid.set(key, [index]);
    }
  }
  return plan;
}
const smooth = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

/** Where one plant of a plan stands. */
export function placement(plant: Plant) {
  const up = new THREE.Vector3(...plant.normal), spin = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), plant.turn);
  return new THREE.Matrix4().compose(new THREE.Vector3(...plant.position), new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), up).multiply(spin), new THREE.Vector3().setScalar(plant.scale));
}
/** Instanced meshes for a plan. `prototype` returns the dressed plant for a key. */
export function instances(plan: Plant[], prototype: (key: string) => THREE.Object3D): THREE.Group {
  const group = new THREE.Group();
  group.name = "planting";
  for (const [key, list] of Map.groupBy(plan, (p) => p.key)) {
    const source = prototype(key);
    source.updateMatrixWorld(true);
    const inverse = source.matrixWorld.clone().invert();
    source.traverse((node) => {
      const mesh = node as THREE.Mesh;
      if (!mesh.isMesh) return;
      const many = new THREE.InstancedMesh(mesh.geometry, mesh.material, list.length), local = inverse.clone().multiply(mesh.matrixWorld);
      list.forEach((p, i) => many.setMatrixAt(i, placement(p).multiply(local)));
      many.name = `${key}/${mesh.name}`;
      many.userData = { ...mesh.userData };
      group.add(many);
    });
  }
  return group;
}
/** The plan as data for a game: one row per plant, grouped by piece. */
export const planData = (plan: Plant[]) => ({
  schema: "vegetation-plan-v1", columns: ["x", "y", "z", "up.x", "up.y", "up.z", "turn", "scale"],
  pieces: Object.fromEntries([...Map.groupBy(plan, (p) => p.key)].map(([key, list]) => [key, list.map((p) => [...p.position, ...p.normal, p.turn, p.scale].map((v) => Math.round(v * 1000) / 1000))])),
});
