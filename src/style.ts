// One wardrobe for every plant and stone: shipped trees, scanned herbs, grown climbers and their hosts wear the same
// four styles and four seasons. A style changes materials, colours and geometry together. Nothing here needs a special
// shader, so a dressed plant can be written to a file and looks the same in a game.
import { random, type Random } from "@moritzbrantner/asset-kit-core";
import * as THREE from "three";
import type { Climber } from "./climber.ts";
import { BARK_LEVEL, blade, climberMesh, type ClimberMeshOptions, LEAF_LEVEL, leafColour, mix, rgb, Sheet } from "./climber-mesh.ts";
import { cloud } from "./coat.ts";
import { type Season, SEASONS } from "./season.ts";
import { islands } from "./wind.ts";

export type Style = "natural" | "storybook" | "painterly" | "ink";
export const STYLES: Record<Style, { title: string; note: string }> = {
  natural: { title: "Natural", note: "Scanned leaves and bark with relief, and light that shines through." },
  storybook: { title: "Storybook", note: "No cut-out cards at all. Leaves join into solid, folded clumps in three clear tones." },
  painterly: { title: "Painterly", note: "Gouache strokes, larger dabs, warm lights and cool shadows." },
  ink: { title: "Ink", note: "Pen lines and hatching over pale washes, with a drawn outline." },
};
type RGB = [number, number, number];
type Kind = "crown" | "herb" | "grown" | "wood" | "stone" | "coat" | "other";
const kinds: [RegExp, Kind][] = [[/^vegetation-leaves$/, "grown"], [/^vegetation-(moss|snow)$/, "coat"], [/^scan-(stump)$/, "wood"], [/^scan-|_Meadow$|_Marsh$|_Forest_Floor$/, "herb"], [/_Leaves$|_Needles$|_Foliage$|^Leaves_/, "crown"], [/_Bark$|_Deadwood$|^vegetation-(bark|root)$/, "wood"], [/stone|monument|rock|limestone/i, "stone"]];
export const kindOf = (material: string): Kind => kinds.find(([pattern]) => pattern.test(material))?.[1] ?? "other";

const smooth = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const linear = (byte: number) => { const v = byte / 255; return v < 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
const bright = (c: RGB) => c[0] * 0.2126 + c[1] * 0.7152 + c[2] * 0.0722;
const scale = (c: RGB, k: number): RGB => [c[0] * k, c[1] * k, c[2] * k];

/** The materials of the kit's texture sets, by style and material name, and the mean colour of any part of a cut-out. */
export class Finishes {
  private sets = new Map<string, THREE.MeshStandardMaterial>();
  private tables = new Map<string, Uint8Array>();
  /** Add a loaded `finish.<style>.<group>` piece and the `data` of its entry in kit.json. */
  add(style: Exclude<Style, "storybook">, board: THREE.Object3D, data?: Record<string, unknown>) {
    board.traverse((node) => { const mesh = node as THREE.Mesh; if (mesh.isMesh) { const m = mesh.material as THREE.MeshStandardMaterial; this.sets.set(`${style}/${m.name}`, m); } });
    for (const [name, text] of Object.entries((data?.colours ?? {}) as Record<string, string>)) this.tables.set(name, Uint8Array.from(atob(text), (c) => c.charCodeAt(0)));
    return this;
  }
  find(style: Style, material: string) { return this.sets.get(`${style === "storybook" ? "painterly" : style}/${material}`); }
  /** Linear mean colour of a rectangle in texture space, and its most flower-like colour with its share. */
  mean(material: string, u0: number, v0: number, u1: number, v1: number): { mean: RGB; flower?: RGB } {
    const table = this.tables.get(material);
    if (!table) return { mean: [0.5, 0.5, 0.5] };
    const cut = (v: number) => Math.min(31, Math.max(0, Math.floor(v * 32))), sum: RGB = [0, 0, 0], odd: RGB = [0, 0, 0];
    let weight = 0, petals = 0;
    for (let y = cut(Math.min(v0, v1) + 0.004); y <= cut(Math.max(v0, v1) - 0.004); y++) for (let x = cut(Math.min(u0, u1) + 0.004); x <= cut(Math.max(u0, u1) - 0.004); x++) {
      const i = (y * 32 + x) * 4, a = table[i + 3] / 255, c: RGB = [linear(table[i]), linear(table[i + 1]), linear(table[i + 2])];
      if (a < 0.02) continue;
      weight += a; for (let k = 0; k < 3; k++) sum[k] += c[k] * a;
      if (c[1] < Math.max(c[0] * 1.02, c[2] * 1.25) && bright(c) > 0.09) { petals += a; for (let k = 0; k < 3; k++) odd[k] += c[k] * a; }
    }
    if (!weight) return { mean: [0.5, 0.5, 0.5] };
    return { mean: scale(sum, 1 / weight), flower: petals / weight > 0.1 ? scale(odd, 1 / petals) : undefined };
  }
}
/** Load the texture sets through any loader: `stage.load` on the page, `context.load` in a build. */
export async function loadFinishes(styles: Style[], groups: string[], load: (key: string) => Promise<{ scene: THREE.Object3D; data?: Record<string, unknown> } | undefined>) {
  const finishes = new Finishes(), wanted = new Set(styles.flatMap((s) => (s === "storybook" ? ["painterly" as const, "natural" as const] : s === "natural" ? ["natural" as const] : [s, "natural" as const])));
  await Promise.all([...wanted].flatMap((style) => groups.map(async (group) => { const board = await load(`finish.${style}.${group}`); if (board) finishes.add(style, board.scene, board.data); })));
  return finishes;
}

const AUTUMN: [RegExp, string[]][] = [
  [/birch/, ["#d9a520", "#e3b83a", "#c98d1c"]], [/beech/, ["#c0641c", "#d9882a", "#a5481a", "#cf7a24"]], [/oak/, ["#a8641f", "#c08a2c", "#8c4f1e", "#b3752a"]], [/alder|elder|hazel/, ["#b79a2e", "#c7a93a", "#9a7d28"]],
  [/apple|pear|plum|hawthorn|cherry/, ["#c4541f", "#d98a26", "#a83420", "#dba638"]], [/bramble/, ["#a03a26", "#b8602a", "#7f2f26"]],
];
const evergreens = /holly|juniper|yew|spruce|pine|fir|needle|ivy|moss|fern-(hart|poly)/;
/** What one leaf or card looks like at this time of year. `chance` is its own fixed random number. */
export function seasonal(colour: RGB, season: Season, chance: number, options: { evergreen: boolean; palette?: string[]; up?: number }): RGB {
  const now = SEASONS[season], { evergreen, up = 0 } = options, palette = options.palette ?? ["#c98a26", "#b8621f", "#d2a53a"];
  let c = colour;
  if (evergreen) c = mix(c, scale(rgb("#5a5638"), bright(c) * 4), now.dull * 0.6);
  else if (now.turn > 0) { const at = (chance * 7.77) % 1, target = rgb(palette[Math.floor(at * palette.length)]); c = mix(c, scale(target, 0.75 + 0.5 * ((chance * 31.3) % 1)), now.turn * smooth(-0.1, 0.35, 1.1 - ((chance * 3.31) % 1))); }
  else if (now.fresh > 0) c = mix(c, scale(rgb("#9cbd4e"), 0.6 + Math.min(0.7, bright(c) * 3)), now.fresh * 0.6);
  if (now.snow > 0 && up > 0.2) c = mix(c, [0.86, 0.9, 0.96], smooth(0.2, 0.7, up) * (evergreen ? 0.95 : 0.6));
  return c;
}

/** One card, blade or leaf of a foliage mesh. */
type Card = { vertices: number[]; triangles: number[]; centre: THREE.Vector3; normal: THREE.Vector3; colour: RGB; texture: RGB; flower?: RGB; chance: number; wind: [number, number, number]; low: THREE.Vector3; high: THREE.Vector3; size: number };
function cards(geometry: THREE.BufferGeometry, material: string, finishes: Finishes, seed: string): Card[] {
  const own = islands(geometry), { position, normal, uv, color, _wind } = geometry.attributes, groups = new Map<number, Card>(), index = geometry.index, p = new THREE.Vector3(), n = new THREE.Vector3();
  for (let i = 0; i < position.count; i++) { let card = groups.get(own[i]); if (!card) groups.set(own[i], card = { vertices: [], triangles: [], centre: new THREE.Vector3(), normal: new THREE.Vector3(), colour: [0, 0, 0], texture: [1, 1, 1], chance: 0, wind: [0, 0, 0], low: new THREE.Vector3(0, Infinity, 0), high: new THREE.Vector3(0, -Infinity, 0), size: 0 }); card.vertices.push(i); }
  const count = index?.count ?? position.count;
  for (let k = 0; k < count; k += 3) { const v = index ? index.getX(k) : k; groups.get(own[v])!.triangles.push(v, index ? index.getX(k + 1) : k + 1, index ? index.getX(k + 2) : k + 2); }
  let serial = 0;
  for (const card of groups.values()) {
    const m = card.vertices.length; let u0 = 1, u1 = 0, v0 = 1, v1 = 0; const shade: RGB = [0, 0, 0];
    card.chance = random(`${seed}/${serial++}`)();
    for (const i of card.vertices) {
      p.fromBufferAttribute(position, i); card.centre.add(p); if (p.y < card.low.y) card.low.copy(p); if (p.y > card.high.y) card.high.copy(p);
      if (normal) card.normal.add(n.fromBufferAttribute(normal, i));
      const u = uv.getX(i) - Math.floor(uv.getX(i) - 1e-6), v = uv.getY(i) - Math.floor(uv.getY(i) - 1e-6); u0 = Math.min(u0, u); u1 = Math.max(u1, u); v0 = Math.min(v0, v); v1 = Math.max(v1, v);
      for (let k = 0; k < 3; k++) { shade[k] += (color ? color.getComponent(i, k) : 1) / m; if (_wind) card.wind[k] += _wind.getComponent(i, k) / m; }
    }
    card.centre.multiplyScalar(1 / m); card.normal.normalize();
    for (const i of card.vertices) card.size = Math.max(card.size, p.fromBufferAttribute(position, i).distanceTo(card.centre) * 2);
    const { mean, flower } = finishes.mean(material, u0, v0, u1, v1);
    card.texture = mean; card.colour = [shade[0] * mean[0], shade[1] * mean[1], shade[2] * mean[2]];
    if (flower) card.flower = [shade[0] * flower[0], shade[1] * flower[1], shade[2] * flower[2]];
  }
  return [...groups.values()];
}

/** Colours a style makes of a natural one. */
function grade(c: RGB, style: Style, chance: number): RGB {
  const l = bright(c);
  if (style === "painterly") { // Dabs of ochre, green and blue lie side by side, as gouache is laid.
    const k = 0.7 + 0.66 * ((chance * 17.7) % 1), warm = smooth(0.03, 0.2, l), dab = (chance * 41.3) % 1;
    c = mix(c, dab < 0.3 ? [l * 1.75, l * 1.05, l * 0.25] : dab < 0.55 ? [l * 0.35, l * 1.0, l * 1.45] : [l * 0.7, l * 1.25, l * 0.4], 0.42);
    return scale(mix(mix(c, [l * 0.55, l * 0.95, l * 1.5], 0.32 * (1 - warm)), [c[0] * 1.35 + 0.02, c[1] * 1.16, c[2] * 0.75], warm * 0.75), k * 1.2);
  }
  if (style === "ink") { const top = Math.max(c[0], c[1], c[2], 0.001), pure: RGB = [c[0] / top, c[1] / top, c[2] / top], strength = 0.5 + 0.22 * ((chance * 11.3) % 1); return scale(mix([0.94, 0.9, 0.82], mix(pure, [1, 1, 1], 0.24), strength), 0.72 + 0.34 * smooth(0, 0.18, l)); }
  if (style === "storybook") { const s = c[0] > c[1] ? 1.34 : 1.14; return [Math.max(0, l + (c[0] - l) * s) * 1.08, Math.max(0, l + (c[1] - l) * s) * 1.08, Math.max(0.35 * l, l + (c[2] - l) * s) * 1.08]; }
  return c;
}

export type DressOptions = { style: Style; season: Season; finishes: Finishes; seed?: number | string; evergreen?: boolean; /** Storybook shapes for the distance. */ coarse?: boolean; /** Key or name that tells the species, for its autumn colours. */ key?: string };
const paint = (values: number[], size: number) => (values.every((v) => v <= 1) && size === 4 ? new THREE.BufferAttribute(Uint8Array.from(values, (v) => Math.round(Math.max(0, v) * 255)), 4, true) : new THREE.Float32BufferAttribute(size === 4 ? values.filter((_, i) => i % 4 < 3) : values, 3));

/** Files may pack several attributes into one array or into small integers. Work needs plain ones. */
export function unpack(geometry: THREE.BufferGeometry) {
  const out = new THREE.BufferGeometry();
  for (const [name, from] of Object.entries(geometry.attributes)) {
    const real = name === "position" || name === "normal" || name === "tangent" || name.startsWith("uv"), packed = (from as unknown as THREE.InterleavedBufferAttribute).isInterleavedBufferAttribute, size = from.itemSize;
    if (!packed && !(real && !(from.array instanceof Float32Array))) { out.setAttribute(name, from.clone()); continue; }
    const array = real ? new Float32Array(from.count * size) : new (from.array.constructor as Float32ArrayConstructor)(from.count * size), to = new THREE.BufferAttribute(array, size, !real && from.normalized);
    for (let i = 0; i < from.count; i++) for (let k = 0; k < size; k++) to.setComponent(i, k, from.getComponent(i, k));
    out.setAttribute(name, to);
  }
  if (geometry.index) out.setIndex(geometry.index.clone());
  return out;
}
/** Shipped bushes are round. Swell and dent the whole mass, so that no two sides are alike. */
function lump(geometry: THREE.BufferGeometry, middle: THREE.Vector3, seed: string, cards: boolean) {
  const { position } = geometry.attributes, rng = random(`${seed}/lump`), shift = rng.range(0, 90), p = new THREE.Vector3(), d = new THREE.Vector3(), swell = (at: THREE.Vector3) => { d.copy(at).sub(middle).normalize(); return 0.66 + 0.62 * cloud(d.x * 1.5 + shift, d.y * 1.5, d.z * 1.5, 5) + 0.16 * (cloud(d.x * 4 + shift, d.y * 4, d.z * 4, 9) - 0.5); };
  if (!cards) { for (let i = 0; i < position.count; i++) { p.fromBufferAttribute(position, i); const k = swell(p) * 0.9; p.sub(middle).multiplyScalar(k).add(middle); position.setXYZ(i, p.x, p.y, p.z); } geometry.computeVertexNormals(); return; }
  const own = islands(geometry), sum = new Map<number, THREE.Vector4>();
  for (let i = 0; i < position.count; i++) { const s = sum.get(own[i]) ?? new THREE.Vector4(); s.x += position.getX(i); s.y += position.getY(i); s.z += position.getZ(i); s.w++; sum.set(own[i], s); }
  const move = new Map([...sum].map(([id, s]) => { const c = new THREE.Vector3(s.x, s.y, s.z).divideScalar(s.w), k = swell(c) * rng.range(0.94, 1.14); return [id, c.clone().sub(middle).multiplyScalar(k - 1)]; }));
  for (let i = 0; i < position.count; i++) { const m = move.get(own[i])!; position.setXYZ(i, position.getX(i) + m.x, Math.max(position.getY(i) + m.y, Math.min(0, position.getY(i))), position.getZ(i) + m.z); }
}

/** Shipped crowns are few large cards. Each becomes several small twigs around the same place, turned every way, so that a leaf has its true size and the crown has depth. */
function twigs(geometry: THREE.BufferGeometry, side: number, seed: string, bush?: THREE.Vector3): THREE.BufferGeometry {
  const { position, uv } = geometry.attributes, own = islands(geometry), index = geometry.index, corner = (k: number) => (index ? index.getX(k) : k), first = new Map<number, number>(), all = new Map<number, number[]>(), rng = random(`${seed}/twigs`);
  for (let k = 0; k < (index?.count ?? position.count); k += 3) if (!first.has(own[corner(k)])) first.set(own[corner(k)], k);
  for (let i = 0; i < position.count; i++) { const list = all.get(own[i]); if (list) list.push(i); else all.set(own[i], [i]); }
  const names = Object.keys(geometry.attributes).filter((n) => n !== "tangent"), out = new Map(names.map((n) => [n, [] as number[]])), order: number[] = [];
  const [a, b, c] = [0, 1, 2].map(() => new THREE.Vector3()), across = new THREE.Vector3(), up = new THREE.Vector3(), normal = new THREE.Vector3(), centre = new THREE.Vector3(), turn = new THREE.Quaternion(), spin = new THREE.Quaternion(), x = new THREE.Vector3(), y = new THREE.Vector3(), n = new THREE.Vector3(), p = new THREE.Vector3();
  let count = 0;
  for (const [id, list] of all) {
    const k = first.get(id);
    if (k === undefined) continue;
    const [i, j, l] = [corner(k), corner(k + 1), corner(k + 2)], du1 = uv.getX(j) - uv.getX(i), dv1 = uv.getY(j) - uv.getY(i), du2 = uv.getX(l) - uv.getX(i), dv2 = uv.getY(l) - uv.getY(i), area = du1 * dv2 - du2 * dv1;
    let u0 = 9, u1 = -9, v0 = 9, v1 = -9; centre.set(0, 0, 0);
    for (const v of list) { u0 = Math.min(u0, uv.getX(v)); u1 = Math.max(u1, uv.getX(v)); v0 = Math.min(v0, uv.getY(v)); v1 = Math.max(v1, uv.getY(v)); centre.add(p.fromBufferAttribute(position, v)); }
    centre.divideScalar(list.length);
    if (Math.abs(area) < 1e-9) continue;
    a.fromBufferAttribute(position, i); b.fromBufferAttribute(position, j).sub(a); c.fromBufferAttribute(position, l).sub(a);
    // How the picture lies on the card: one vector along each side of its cell.
    across.copy(b).multiplyScalar(dv2).addScaledVector(c, -dv1).multiplyScalar((u1 - u0) / area); up.copy(c).multiplyScalar(du1).addScaledVector(b, -du2).multiplyScalar((v1 - v0) / area); normal.crossVectors(across, up).normalize();
    const long = Math.sqrt(across.length() * up.length()), pieces = Math.min(side < 0.8 && !bush ? 11 : 7, Math.max(bush ? 2 : 1, Math.round((long / side) ** 2 * 0.95))), small = pieces === 1 ? 1 : Math.min(1, (side / long) * 1.08);
    const mean = names.map((name) => { const from = geometry.attributes[name], m = Array.from({ length: from.itemSize }, (_, q) => list.reduce((t, v) => t + from.getComponent(v, q), 0) / list.length); return m; });
    for (let q = 0; q < pieces; q++) {
      const loose = pieces > 1 ? 1 : 0, size = small * (loose ? rng.range(0.82, 1.2) : 1);
      spin.setFromAxisAngle(normal, loose * rng.range(-0.75, 0.75)); turn.setFromAxisAngle(x.copy(across).normalize(), loose * rng.range(-0.8, 0.8)).multiply(spin); spin.setFromAxisAngle(y.copy(up).normalize(), loose * rng.range(-0.9, 0.9)); turn.premultiply(spin);
      x.copy(across).applyQuaternion(turn).multiplyScalar(size); y.copy(up).applyQuaternion(turn).multiplyScalar(size); n.crossVectors(x, y).normalize();
      const bristle = bush && q % 2 === 1;
      const away = loose * (1 - small) * 0.55; p.copy(centre).addScaledVector(across, rng.range(-1, 1) * away).addScaledVector(up, rng.range(-1, 1) * away).addScaledVector(normal, rng.range(-0.22, 0.22) * loose * long * (1 - small));
      if (bristle) { // Every other twig of a bush points out of it, so that its outline is made of shoots.
        const long = y.length(), wide = x.length();
        n.copy(p).sub(bush).setY((p.y - bush.y) * 0.6).normalize();
        y.copy(n).add(x.set(rng.range(-0.6, 0.6), rng.range(0.35, 1), rng.range(-0.6, 0.6))).normalize();
        p.addScaledVector(n, long * rng.range(0.02, 0.24));
        x.crossVectors(y, n.set(rng.range(-1, 1), rng.range(-0.4, 0.4), rng.range(-1, 1))).normalize().multiplyScalar(wide); y.multiplyScalar(long); n.crossVectors(x, y).normalize();
      }
      const light = rng.range(0.84, 1.14);
      for (const [cx, cy] of [[-0.5, -0.5], [0.5, -0.5], [0.5, 0.5], [-0.5, 0.5]]) names.forEach((name, m) => {
        const to = out.get(name)!;
        if (name === "position") to.push(p.x + x.x * cx + y.x * cy, p.y + x.y * cx + y.y * cy, p.z + x.z * cx + y.z * cy);
        else if (name === "normal") to.push(n.x, n.y, n.z);
        else if (name === "uv") to.push(u0 + (u1 - u0) * (cx + 0.5), v0 + (v1 - v0) * (cy + 0.5));
        else if (name === "color") mean[m].forEach((v, w) => to.push(w < 3 ? Math.min(1, v * light) : v));
        else to.push(...mean[m]);
      });
      order.push(count, count + 1, count + 2, count, count + 2, count + 3); count += 4;
    }
  }
  const made = new THREE.BufferGeometry();
  names.forEach((name) => { const from = geometry.attributes[name] as THREE.BufferAttribute, to = new THREE.BufferAttribute(new (from.array.constructor as Float32ArrayConstructor)(count * from.itemSize), from.itemSize, from.normalized), values = out.get(name)!; for (let i = 0; i < count; i++) for (let k = 0; k < from.itemSize; k++) to.setComponent(i, k, values[i * from.itemSize + k]); made.setAttribute(name, to); });
  made.setIndex(order);
  return made;
}

/** A dressed copy. The original stays as it is. */
export function dress(object: THREE.Object3D, options: DressOptions): THREE.Group {
  const { style, season, finishes, seed = 1 } = options, key = options.key ?? object.name, evergreen = options.evergreen ?? evergreens.test(key), palette = AUTUMN.find(([pattern]) => pattern.test(key))?.[1], result = new THREE.Group();
  result.name = object.name;
  object.updateMatrixWorld(true);
  const inverse = object.matrixWorld.clone().invert(), crown: { cards: Card[]; geometry: THREE.BufferGeometry; name: string }[] = [];
  const tall = new THREE.Box3().setFromObject(object).getSize(new THREE.Vector3()).y, shrub = /woodland-bushes/.test(key) ? new THREE.Box3().setFromObject(object).applyMatrix4(inverse) : undefined;
  object.traverse((node) => {
    const mesh = node as THREE.Mesh;
    if (!mesh.isMesh) return;
    const source = mesh.material as THREE.MeshStandardMaterial, kind = kindOf(source.name);
    let geometry = unpack(mesh.geometry).applyMatrix4(inverse.clone().multiply(mesh.matrixWorld));
    if (kind === "crown" || kind === "herb") {
      if (shrub) lump(geometry, shrub.getCenter(new THREE.Vector3()), `${key}/${seed}`, !/^Leaves_Core/.test(source.name));
      if (/^Leaves_Core/.test(source.name)) { // The dark filling inside a bush.
        if (!evergreen && season === "winter") return;
        const middle = shrub?.getCenter(new THREE.Vector3()) ?? new THREE.Vector3(), core = new THREE.Mesh(geometry.translate(-middle.x, 0, -middle.z).scale(0.82, 0.88, 0.82).translate(middle.x, 0, middle.z), source.clone()); core.name = mesh.name;
        if (style === "ink") (core.material as THREE.MeshStandardMaterial).color.set("#8f8a78"); else if (style !== "natural") (core.material as THREE.MeshStandardMaterial).color.setRGB(1.6, 1.5, 1.6);
        result.add(core); return;
      }
      const broad = kind === "crown" && !/needle|pine|spruce|fir|juniper|yew/i.test(`${key} ${source.name}`) && (style === "natural" || style === "ink");
      if (broad) geometry = twigs(geometry, shrub ? 0.46 : Math.min(0.86, Math.max(0.44, tall * 0.1)), `${key}/${seed}`, shrub?.getCenter(new THREE.Vector3()));
      const list = cards(geometry, source.name, finishes, `${seed}/${mesh.name}`);
      if (style === "storybook") { crown.push({ cards: list, geometry, name: source.name }); return; }
      const made = foliage(geometry, list, kind, source, options, evergreen, palette);
      if (made) { made.name = mesh.name; result.add(made); }
      return;
    }
    for (const part of solid(geometry, source, kind, mesh, options)) result.add(part);
  });
  for (const part of crown.length ? storybookFoliage(crown, options, evergreen, palette) : []) result.add(part);
  const blossoms = season === "spring" && /apple|pear|plum|hawthorn|cherry/.test(key) && style !== "storybook" ? blossom(object, inverse, options) : undefined;
  if (blossoms) result.add(blossoms);
  return result;
}

/** Cards stay cards: thinned, recoloured and, when painted, larger and rounder in the light. */
function foliage(geometry: THREE.BufferGeometry, list: Card[], kind: Kind, source: THREE.MeshStandardMaterial, options: DressOptions, evergreen: boolean, palette?: string[]) {
  const { style, season, finishes } = options, now = SEASONS[season], keep = kind === "herb" ? (season === "winter" ? 0.55 : 1) : evergreen ? 1 : now.leaves < 0.1 ? 0 : now.leaves, { position, normal } = geometry.attributes, colour = new Array<number>(position.count * 4).fill(1), index: number[] = [], bounds = new THREE.Box3().setFromBufferAttribute(position as THREE.BufferAttribute), middle = bounds.getCenter(new THREE.Vector3()), v = new THREE.Vector3(), out = new THREE.Vector3();
  middle.y -= (bounds.max.y - bounds.min.y) * 0.2;
  for (const card of list) {
    if ((card.chance * 5.93) % 1 >= keep) continue;
    for (const i of card.triangles) index.push(i);
    const wilt = kind === "herb" && !evergreen ? { evergreen: false, palette: ["#8f7a40", "#7d6733", "#9c8850"] } : { evergreen, palette };
    let c = seasonal(card.colour, season, kind === "herb" && season === "autumn" ? card.chance * 0.5 + 0.5 : card.chance, { ...wilt, up: Math.abs(card.normal.y) * (kind === "herb" ? 0.32 : 0.8) });
    if (kind === "herb" && season === "autumn") c = mix(card.colour, c, 0.55);
    if (kind === "crown") c = scale(c, evergreen ? 1.2 : season === "summer" ? 1.45 : 1.15);
    c = grade(c, style, card.chance);
    const factor: RGB = style === "ink" ? c : [c[0] / Math.max(0.02, card.texture[0]), c[1] / Math.max(0.02, card.texture[1]), c[2] / Math.max(0.02, card.texture[2])], grown = (style === "painterly" ? 1.5 : 1) * (kind === "crown" && !evergreen ? now.size : 1);
    for (const i of card.vertices) {
      v.fromBufferAttribute(position, i);
      if (kind === "crown" && grown !== 1) { v.sub(card.centre).multiplyScalar(grown).add(card.centre); position.setXYZ(i, v.x, v.y, v.z); }
      // Crowns are lit as one round mass, painted ones most of all.
      if (kind === "crown" && normal) { out.copy(card.centre).sub(middle).normalize(); out.y += 0.45; out.normalize(); v.fromBufferAttribute(normal, i); if (v.dot(out) < 0) v.negate(); v.lerp(out, style === "painterly" ? 0.7 : 0.5).normalize(); normal.setXYZ(i, v.x, v.y, v.z); }
      // Blades that stand upright still take their light from the sky, as the ground around them does.
      if (kind === "herb" && normal) { v.fromBufferAttribute(normal, i); if (v.y < 0) v.negate(); v.lerp(out.set(0, 1, 0), 0.68).normalize(); normal.setXYZ(i, v.x, v.y, v.z); }
      colour.splice(i * 4, 3, factor[0], factor[1], factor[2]);
    }
  }
  if (!index.length) return undefined;
  geometry.setIndex(index);
  geometry.setAttribute("color", paint(colour, 4));
  geometry.deleteAttribute("color_1");
  const own = (finishes.find(style, source.name) ?? source).clone();
  own.vertexColors = true; own.color.set("#ffffff"); own.userData = { ...own.userData, leaf: true };
  if (style !== "natural") { own.normalMap = null; own.roughnessMap = null; own.roughness = 1; }
  // A crown is many small leaves that face every way. One shared highlight would make it plastic.
  else if (kind === "crown") { own.roughnessMap = null; own.roughness = 0.94; own.normalScale.setScalar(0.6); }
  const mesh = new THREE.Mesh(compact(geometry), own);
  mesh.userData.foliage = true;
  return mesh;
}
/** Drop vertices that no triangle uses. */
export function compact(geometry: THREE.BufferGeometry) {
  const index = geometry.index!, used = new Map<number, number>(), next = new Array<number>(index.count);
  for (let i = 0; i < index.count; i++) { const v = index.getX(i); let to = used.get(v); if (to === undefined) used.set(v, to = used.size); next[i] = to; }
  if (used.size === geometry.attributes.position.count) return geometry;
  const out = new THREE.BufferGeometry();
  for (const [name, from] of Object.entries(geometry.attributes) as [string, THREE.BufferAttribute][]) { const array = new (from.array.constructor as Float32ArrayConstructor)(used.size * from.itemSize); for (const [a, b] of used) for (let k = 0; k < from.itemSize; k++) array[b * from.itemSize + k] = from.array[a * from.itemSize + k]; out.setAttribute(name, new THREE.BufferAttribute(array, from.itemSize, from.normalized)); }
  out.setIndex(next);
  return out;
}

/** Bark, stone and coats. */
const GROUND: Record<string, RGB> = { "vegetation-ground": [0.33, 0.4, 0.13], "vegetation-soil": [0.36, 0.2, 0.11] };
const COAT: Record<string, RGB> = { "vegetation-moss": [0.2, 0.36, 0.05], "vegetation-snow": [0.86, 0.9, 0.98] };
function solid(geometry: THREE.BufferGeometry, source: THREE.MeshStandardMaterial, kind: Kind, mesh: THREE.Mesh, options: DressOptions): THREE.Mesh[] {
  const { style, season, finishes } = options, own = (finishes.find(style, source.name) ?? source).clone(), { position, normal, color } = geometry.attributes, winter = SEASONS[season].snow > 0;
  own.vertexColors = source.vertexColors || Boolean(color);
  own.side = source.side; own.alphaTest = source.alphaTest;
  own.userData = { ...own.userData, ...source.userData };
  if (kind === "wood" && winter && source.name !== "vegetation-bark" && source.name !== "vegetation-root") { // Snow rests on every bough.
    const values: number[] = [];
    for (let i = 0; i < position.count; i++) { const lie = smooth(0.35, 0.8, normal.getY(i)); for (let k = 0; k < 3; k++) values.push((color ? color.getComponent(i, k) : 1) * (1 - lie) + [2.3, 2.4, 2.6][k] * lie * 0.9); values.push(1); }
    geometry.setAttribute("color", paint(values, 4)); own.vertexColors = true;
  }
  geometry.deleteAttribute("color_1");
  if (style !== "natural") { own.normalMap = null; own.roughnessMap = null; own.roughness = 1; }
  const name = mesh.name;
  const plainGround = style === "storybook" && GROUND[source.name];
  if (plainGround) { // Earth and turf are one calm colour, so that the shapes on them speak.
    own.map = null; own.color.setRGB(...plainGround);
    const made = new THREE.Mesh(geometry, own); made.name = name; return [made];
  }
  const felt = style === "storybook" && kind === "coat" && COAT[source.name];
  if (felt) { own.map = null; own.color.setRGB(...felt); const made = new THREE.Mesh(geometry, own); made.name = name; return [made]; }
  if (style === "storybook") {
    const flat = geometry.index ? geometry.toNonIndexed() : geometry;
    if (kind !== "coat") { flat.deleteAttribute("tangent"); flat.computeVertexNormals(); }
    // Cool stone against warm wood. Every facet has its own tone.
    const n = flat.attributes.normal, old = flat.attributes.color, values: number[] = [], tone = kind === "stone" ? [1.02, 0.98, 1.08] : kind === "wood" ? [1.32, 1.06, 0.9] : [1.08, 1.06, 0.94];
    for (let i = 0; i < n.count; i++) { const f = Math.floor(i / 3), x = Math.sin(f * 12.9898) * 43758.5453, k = (0.88 + 0.16 * (x - Math.floor(x))) * (0.86 + 0.2 * n.getY(i)); for (let c = 0; c < 3; c++) values.push((old ? old.getComponent(i, c) : 1) * tone[c] * k); values.push(old && old.itemSize === 4 ? old.getW(i) : 1); }
    if (kind === "coat") flat.setAttribute("color", new THREE.BufferAttribute(Uint8Array.from(values, (v) => Math.min(255, Math.round(v * 255))), 4, true)); else flat.setAttribute("color", paint(values, 4));
    own.vertexColors = true;
    const made = new THREE.Mesh(flat, own); made.name = name; return [made];
  }
  const made = new THREE.Mesh(geometry, own);
  made.name = name;
  if (style !== "ink") return [made];
  if (color && kind === "wood") { // Wash instead of wood colour.
    const values: number[] = [];
    for (let i = 0; i < position.count; i++) { const c = grade([color.getX(i), color.getY(i), color.getZ(i)], "ink", 0.3); values.push(Math.min(1, c[0]), Math.min(1, c[1]), Math.min(1, c[2]), 1); }
    geometry.setAttribute("color", paint(values, 4));
  }
  return kind === "coat" ? [made] : [made, outline(made)];
}
/** A dark hull just outside the shape, seen only from within: the drawn contour. */
export function outline(mesh: THREE.Mesh, width = 0.009): THREE.Mesh {
  const { position, normal, _wind } = mesh.geometry.attributes, sums = new Map<string, THREE.Vector3>(), id = (i: number) => `${Math.round(position.getX(i) * 4000)},${Math.round(position.getY(i) * 4000)},${Math.round(position.getZ(i) * 4000)}`, n = new THREE.Vector3(), out = new Float32Array(position.count * 3), away = new Float32Array(position.count * 3);
  for (let i = 0; i < position.count; i++) { const key = id(i), sum = sums.get(key); n.fromBufferAttribute(normal, i); if (sum) sum.add(n); else sums.set(key, n.clone()); }
  // Thin things get a thin line.
  const box = new THREE.Box3().setFromBufferAttribute(position as THREE.BufferAttribute).getSize(new THREE.Vector3()), wide = Math.min(width, box.length() * 0.004);
  for (let i = 0; i < position.count; i++) { n.copy(sums.get(id(i))!).normalize(); out.set([position.getX(i) + n.x * wide, position.getY(i) + n.y * wide, position.getZ(i) + n.z * wide], i * 3); away.set([-n.x, -n.y, -n.z], i * 3); }
  const geometry = new THREE.BufferGeometry(), from = mesh.geometry.index, index: number[] = [], count = from?.count ?? position.count;
  geometry.setAttribute("position", new THREE.BufferAttribute(out, 3)); geometry.setAttribute("normal", new THREE.BufferAttribute(away, 3));
  if (_wind) geometry.setAttribute("_wind", _wind.clone());
  for (let k = 0; k < count; k += 3) { const [a, b, c] = [0, 1, 2].map((q) => (from ? from.getX(k + q) : k + q)); index.push(a, c, b); }
  geometry.setIndex(index);
  const line = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ name: "vegetation-line", color: "#1b1815", roughness: 1, metalness: 0 }));
  line.name = `${mesh.name}-line`;
  line.userData.line = true;
  return line;
}

/** Blossom on the outer twigs of fruit trees. */
function blossom(object: THREE.Object3D, inverse: THREE.Matrix4, options: DressOptions) {
  const sheet = new Sheet(), rng = random(`${options.seed ?? 1}/blossom`), size = /apple|pear|plum|hawthorn/.exec(options.key ?? object.name)?.[0], tint = rgb(size === "apple" ? "#ffe3ea" : "#ffffff");
  object.traverse((node) => {
    const mesh = node as THREE.Mesh;
    if (!mesh.isMesh || kindOf((mesh.material as THREE.Material).name) !== "crown" || /^Leaves_Core/.test((mesh.material as THREE.Material).name)) return;
    const geometry = mesh.geometry.clone().applyMatrix4(inverse.clone().multiply(mesh.matrixWorld)), box = new THREE.Box3().setFromBufferAttribute(geometry.attributes.position as THREE.BufferAttribute), middle = box.getCenter(new THREE.Vector3()), up = new THREE.Vector3(0, 1, 0);
    for (const card of cards(geometry, (mesh.material as THREE.Material).name, options.finishes, "blossom")) {
      const across = Math.max(0.5, card.size);
      for (let k = 0; k < Math.min(9, Math.round(across * 5)); k++) {
        const base = card.centre.clone().add(new THREE.Vector3(rng.range(-1, 1), rng.range(-0.8, 1), rng.range(-1, 1)).multiplyScalar(across * 0.36)), normal = base.clone().sub(middle).normalize().addScaledVector(new THREE.Vector3(rng.range(-1, 1), rng.range(-0.3, 1), rng.range(-1, 1)), 0.7).normalize(), aim = up.clone().addScaledVector(new THREE.Vector3(rng.range(-1, 1), 0, rng.range(-1, 1)), 0.8).projectOnPlane(normal).normalize(), length = rng.range(0.13, 0.23);
        blade(sheet, { base, aim, normal, length, width: length, cell: "blossom", shape: rng.int(0, 7), rows: 0, fold: -0.08, curl: 0, colour: options.style === "ink" ? [1, 1, 1] : tint, wind: card.wind });
      }
    }
  });
  if (!sheet.index.length) return undefined;
  const own = (options.finishes.find(options.style, "vegetation-leaves") ?? new THREE.MeshStandardMaterial({ name: "vegetation-leaves", alphaTest: 0.5, side: THREE.DoubleSide })).clone();
  own.vertexColors = true; own.userData = { leaf: true };
  const mesh = new THREE.Mesh(sheet.geometry(), own);
  mesh.name = "blossom"; mesh.userData.foliage = true;
  return mesh;
}

// ---- Storybook: everything is solid ----
/** Flat facets with a colour each. */
class Facets {
  position: number[] = []; normal: number[] = []; colour: number[] = []; wind: number[] = [];
  triangle(a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, colour: RGB, wind: [number, number, number][]) {
    const n = b.clone().sub(a).cross(c.clone().sub(a));
    if (n.length() < 1e-9) return;
    n.normalize();
    [a, b, c].forEach((p, i) => { this.position.push(p.x, p.y, p.z); this.normal.push(n.x, n.y, n.z); this.colour.push(colour[0], colour[1], colour[2], 1); const w = wind[Math.min(i, wind.length - 1)]; this.wind.push(w[0], w[1], w[2], 0); });
  }
  /** Give everything since a mark one normal, so that a crease reads as two planes and corners can be shared. */
  flatten(from: number) {
    const sum = new THREE.Vector3(), { normal } = this;
    for (let i = from; i < normal.length; i += 3) { sum.x += normal[i]; sum.y += normal[i + 1]; sum.z += normal[i + 2]; }
    if (sum.lengthSq() < 1e-6) return;
    sum.normalize();
    for (let i = from; i < normal.length; i += 3) { normal[i] = sum.x; normal[i + 1] = sum.y; normal[i + 2] = sum.z; }
  }
  mesh(name: string, double: boolean) {
    const g = new THREE.BufferGeometry(), known = new Map<string, number>(), index: number[] = [], keep: number[] = [];
    for (let i = 0; i < this.position.length / 3; i++) {
      const key = `${this.position.slice(i * 3, i * 3 + 3).map((v) => Math.round(v * 5e4))},${this.normal.slice(i * 3, i * 3 + 3).map((v) => Math.round(v * 500))},${this.colour.slice(i * 4, i * 4 + 3).map((v) => Math.round(v * 255))}`;
      let id = known.get(key); if (id === undefined) { known.set(key, id = keep.length); keep.push(i); } index.push(id);
    }
    const gather = (from: number[], size: number) => keep.flatMap((i) => from.slice(i * size, i * size + size));
    this.position = gather(this.position, 3); this.normal = gather(this.normal, 3); this.colour = gather(this.colour, 4); this.wind = gather(this.wind, 4);
    g.setIndex(index);
    g.setAttribute("position", new THREE.Float32BufferAttribute(this.position, 3)); g.setAttribute("normal", new THREE.Float32BufferAttribute(this.normal, 3)); g.setAttribute("color", paint(this.colour, 4));
    g.setAttribute("_wind", new THREE.BufferAttribute(Uint8Array.from(this.wind, (v) => Math.round(Math.min(1, Math.max(0, v)) * 255)), 4, true));
    const mesh = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ name: double ? "storybook-leaf" : "storybook-clump", vertexColors: true, roughness: 0.82, metalness: 0, side: double ? THREE.DoubleSide : THREE.FrontSide }));
    mesh.name = name; mesh.userData.foliage = true; if (double) (mesh.material as THREE.Material).userData.leaf = true;
    return mesh;
  }
}
const SUN = new THREE.Vector3(0.5, 0.78, 0.38).normalize();
/** Three clear tones: warm light, body, cool shade. */
function tone(c: RGB, light: number): RGB {
  if (light > 0.55) return mix(scale(c, 1.35), [Math.max(c[0], c[1] * 0.92) * 1.4, c[1] * 1.4, c[2] * 1.2], 0.35);
  if (light > 0.05) return c;
  return [c[0] * 0.5, c[1] * 0.64, c[2] * 0.95 + 0.014];
}
const ball = new THREE.IcosahedronGeometry(1, 2), pebble = new THREE.IcosahedronGeometry(1, 1);
/** A chunky mass through a set of points: the support function of the points, softened and cut into facets. */
function clump(facets: Facets, points: THREE.Vector3[], colour: RGB, wind: [number, number, number], rng: Random, leaves: Facets, leafSize: number, snow = false, coarse = false) {
  const centre = points.reduce((s, p) => s.add(p), new THREE.Vector3()).multiplyScalar(1 / points.length), rays: THREE.Vector3[] = [], known = new Map<string, number>(), corner: number[] = [], at = (coarse ? pebble : ball).attributes.position;
  let spread = 0; for (const p of points) spread += p.distanceTo(centre) / points.length;
  for (let i = 0; i < at.count; i++) { const v = new THREE.Vector3().fromBufferAttribute(at, i), key = v.toArray().map((x) => x.toFixed(3)).join(); let id = known.get(key); if (id === undefined) known.set(key, id = rays.push(v.normalize()) - 1); corner.push(id); }
  const reach = rays.map((d) => { let far = 0; for (const p of points) far = Math.max(far, (p.x - centre.x) * d.x + (p.y - centre.y) * d.y + (p.z - centre.z) * d.z); return (Math.min(far, spread * 1.7) * 0.72 + spread * 0.42) * (d.y < -0.35 ? 0.72 : 1) * rng.range(0.88, 1.1); });
  const corners = rays.map((d, i) => centre.clone().addScaledVector(d, reach[i])), sway: [number, number, number] = [wind[0], 0.12, wind[2]];
  for (let f = 0; f < corner.length; f += 3) {
    const [a, b, c] = [corners[corner[f]], corners[corner[f + 1]], corners[corner[f + 2]]], n = b.clone().sub(a).cross(c.clone().sub(a)).normalize(), light = n.dot(SUN) * 0.75 + (a.y + b.y + c.y - centre.y * 3) / (spread * 6);
    facets.triangle(a, b, c, snow && n.y > 0.3 ? scale([0.88, 0.92, 1], rng.range(0.9, 1)) : scale(tone(colour, light + rng.range(-0.1, 0.1)), rng.range(0.93, 1.05)), [sway]);
  }
  // Single folded leaves break the outline.
  for (let k = 0; k < (coarse ? 4 : 13); k++) {
    const i = rng.int(0, rays.length - 1), out = rays[i];
    if (out.y < -0.45) continue;
    const base = centre.clone().addScaledVector(out, reach[i] * 0.93), aim = out.clone().multiplyScalar(0.75).add(new THREE.Vector3(rng.range(-0.9, 0.9), rng.range(-0.75, 0.35), rng.range(-0.9, 0.9))).normalize(), normal = out.clone().addScaledVector(new THREE.Vector3(0, 1, 0), 0.7).projectOnPlane(aim).normalize();
    folded(leaves, "oval", base, aim, normal, leafSize * rng.range(0.8, 1.35), scale(tone(colour, 0.2 + rng() * 0.6), rng.range(0.95, 1.15)), wind);
  }
}
type Shape = [number, number][];
/** Right half outlines from stalk to tip, in units of the leaf's length. */
const SHAPES: Record<string, Shape> = {
  ivy: [[0.1, -0.08], [0.46, 0.08], [0.24, 0.32], [0.3, 0.58], [0.1, 0.62]], heart: [[0.2, -0.1], [0.42, 0.12], [0.36, 0.45], [0.14, 0.78]], oval: [[0.16, 0.08], [0.3, 0.36], [0.24, 0.66]], blade: [[0.09, 0.3], [0.05, 0.75]],
};
/** A fern frond: a stalk that arches over, with pairs of leaflets that are longest below the middle. */
function frond(facets: Facets, base: THREE.Vector3, aim: THREE.Vector3, normal: THREE.Vector3, length: number, colour: RGB, wind: [number, number, number]) {
  const side = new THREE.Vector3().crossVectors(aim, normal).normalize(), up = new THREE.Vector3().crossVectors(side, aim).normalize(), pairs = 9, stalk = scale(mix(colour, rgb("#6b5a2a"), 0.45), 0.8);
  const along = (t: number) => base.clone().addScaledVector(aim, length * t * (1 - 0.12 * t)).addScaledVector(up, -length * 0.3 * t * t), w = (t: number): [number, number, number] => [wind[0], t * 0.8, wind[2]];
  for (let i = 0; i < 4; i++) { const t = i / 4, u = (i + 1) / 4, a = along(t), b = along(u), wide = length * 0.012 * (1.2 - t); facets.triangle(a.clone().addScaledVector(side, -wide), a.clone().addScaledVector(side, wide), b, stalk, [w(t), w(t), w(u)]); }
  for (let i = 0; i < pairs; i++) {
    const t = 0.16 + (i / (pairs - 1)) * 0.8, reach = length * 0.27 * Math.sin(Math.PI * Math.min(1, 0.3 + (1 - t) * 0.62)) * (1.08 - t * 0.8), foot = along(t), ahead = along(Math.min(1, t + 0.05)).sub(foot).normalize(), broad = (length * 0.8 / pairs) * 0.42 * (1.15 - t * 0.45);
    for (const s of [-1, 1]) {
      const way = side.clone().multiplyScalar(s).addScaledVector(ahead, 0.34).addScaledVector(up, -0.16).normalize(), tip = foot.clone().addScaledVector(way, reach), belly = foot.clone().addScaledVector(way, reach * 0.4), front = belly.clone().addScaledVector(ahead, broad), back = belly.clone().addScaledVector(ahead, -broad), shade = s > 0 ? scale(colour, 1.1) : [colour[0] * 0.78, colour[1] * 0.82, colour[2] * 0.95] as RGB, mark = facets.normal.length;
      if (s > 0) { facets.triangle(foot, back, front, shade, [w(t)]); facets.triangle(front, back, tip, shade, [w(t)]); } else { facets.triangle(foot, front, back, shade, [w(t)]); facets.triangle(front, tip, back, shade, [w(t)]); }
      facets.flatten(mark);
    }
  }
  const last = along(0.95), end = along(1.08), wide = length * 0.03; facets.triangle(last.clone().addScaledVector(side, -wide), last.clone().addScaledVector(side, wide), end, colour, [w(1)]);
}
/** One leaf creased along its middle: two halves in two tones. */
function folded(facets: Facets, shape: string, base: THREE.Vector3, aim: THREE.Vector3, normal: THREE.Vector3, length: number, colour: RGB, wind: [number, number, number], bend = 0.18, wide = 1) {
  const side = new THREE.Vector3().crossVectors(aim, normal).normalize(), points = SHAPES[shape] ?? SHAPES.oval;
  const spot = (x: number, y: number) => base.clone().addScaledVector(side, x * length * wide).addScaledVector(aim, y * length).addScaledVector(normal, (-Math.abs(x) * 0.38 - bend * y * y) * length), w = (y: number): [number, number, number] => [wind[0], Math.max(0, y) * 0.8, wind[2]];
  for (const s of [-1, 1]) {
    const shade = s > 0 ? scale(colour, 1.12) : [colour[0] * 0.76, colour[1] * 0.8, colour[2] * 0.95] as RGB, rim = [...points.map(([x, y]) => [x * s, y] as [number, number]), [0, 1] as [number, number]];
    let before: [number, number] = [0, 0];
    const mark = facets.normal.length;
    for (const p of rim) { // Fan from the crease, so every facet touches the fold.
      const crease = Math.min(1, Math.max(0, (before[1] + p[1]) / 2)), a = spot(0, crease), b = spot(before[0], before[1]), c = spot(p[0], p[1]);
      if (s > 0) facets.triangle(a, b, c, shade, [w(crease), w(before[1]), w(p[1])]); else facets.triangle(a, c, b, shade, [w(crease), w(p[1]), w(before[1])]);
      if (crease > 0 && before[1] < p[1] && before[0] !== 0) { const low = Math.max(0, Math.min(before[1], crease) * 0.85); const d = spot(0, low); if (s > 0) facets.triangle(d, b, a, shade, [w(low), w(before[1]), w(crease)]); else facets.triangle(d, a, b, shade, [w(low), w(crease), w(before[1])]); }
      before = p;
    }
    facets.flatten(mark);
  }
}
function storybookFoliage(crown: { cards: Card[]; geometry: THREE.BufferGeometry; name: string }[], options: DressOptions, evergreen: boolean, palette?: string[]): THREE.Mesh[] {
  const { season, seed = 1 } = options, now = SEASONS[season], rng = random(`${seed}/storybook`), body = new Facets(), leaves = new Facets(), p = new THREE.Vector3();
  for (const { cards: list, geometry, name } of crown) {
    const { position } = geometry.attributes;
    if (kindOf(name) === "herb") {
      for (const card of list) {
        if (season === "winter" && (card.chance * 5.93) % 1 > 0.5) continue;
        // Root, tip and spread of the blade it replaces.
        let base = card.low, tip = card.high, far = 0;
        for (const i of card.vertices) { p.fromBufferAttribute(position, i); const d = p.distanceTo(base); if (d > far) { far = d; tip = p.clone(); } }
        const aim = tip.clone().sub(base).normalize(), fern = /fern|bracken/i.test(options.key ?? "") || name === "scan-fern", wilted = seasonal(card.colour, season, 0.3 + card.chance * 0.5, { evergreen: evergreen || season !== "winter", palette: ["#a8924a"], up: 0.3 }), c = grade(season === "autumn" ? mix(card.colour, rgb("#a88a3a"), 0.5) : wilted, "storybook", card.chance), broad = /dock|celandine|sorrel|periwinkle|nettle|dandelion/.test(`${options.key} ${name}`);
        const count = fern || broad ? 1 : card.size > 0.35 ? 4 : 1;
        for (let k = 0; k < count; k++) {
          const turn = rng.range(-0.35, 0.35), way = aim.clone().add(new THREE.Vector3(Math.sin(turn * 9) * 0.28, 0, Math.cos(turn * 11) * 0.28)).normalize(), foot = count > 1 ? base.clone().add(new THREE.Vector3(rng.range(-0.5, 0.5), 0, rng.range(-0.5, 0.5)).multiplyScalar(card.size * 0.4)) : base, normal = new THREE.Vector3(way.x, 0.25 - way.y * 0.1, way.z).addScaledVector(new THREE.Vector3(rng.range(-1, 1), 0.4, rng.range(-1, 1)), 0.6).projectOnPlane(way).normalize();
          const long = far * rng.range(0.75, 1.05), hue = scale(c, rng.range(0.85, 1.2));
          if (fern) frond(leaves, foot, way, normal, long, hue, card.wind); else folded(leaves, broad ? "oval" : "blade", foot, way, normal, long, hue, card.wind, 0.25);
        }
        if (card.flower && !fern && season !== "winter" && (card.chance * 9.1) % 1 < 0.75) bloomHead(leaves, tip, card.size * 0.14 + 0.025, grade(card.flower, "storybook", card.chance), card.wind, rng);
      }
      continue;
    }
    const alive = list.filter((c) => (c.chance * 5.93) % 1 < (evergreen ? 1 : now.leaves < 0.1 ? 0 : now.leaves)), whole = alive.map((c) => c.colour).sort((a, b) => bright(a) - bright(b))[alive.length >> 1];
    if (!alive.length) continue;
    // Gather cards into even clumps: grid first, then a few rounds of pulling together.
    const box = new THREE.Box3(); for (const c of alive) box.expandByPoint(c.centre);
    const cell = Math.max(0.42, box.getSize(new THREE.Vector3()).length() / 7), seeds = new Map<string, Card[]>();
    for (const c of alive) { const key = `${Math.round(c.centre.x / cell)},${Math.round(c.centre.y / cell)},${Math.round(c.centre.z / cell)}`, l = seeds.get(key); if (l) l.push(c); else seeds.set(key, [c]); }
    let centres = [...seeds.values()].filter((l) => l.length > alive.length / 400).map((l) => l.reduce((s, c) => s.add(c.centre), new THREE.Vector3()).multiplyScalar(1 / l.length)), groups: Card[][] = [];
    for (let pass = 0; pass < 4; pass++) { groups = centres.map(() => []); for (const c of alive) { let best = 0, near = Infinity; centres.forEach((q, i) => { const d = q.distanceToSquared(c.centre); if (d < near) { near = d; best = i; } }); groups[best].push(c); } centres = groups.map((g, i) => (g.length ? g.reduce((s, c) => s.add(c.centre), new THREE.Vector3()).multiplyScalar(1 / g.length) : centres[i])); }
    const bloom = season === "spring" && /apple|pear|plum|hawthorn|cherry/.test(options.key ?? "");
    for (const group of groups) {
      if (group.length < 2) continue;
      const points: THREE.Vector3[] = []; for (const c of group) for (const i of c.vertices) points.push(p.fromBufferAttribute(position, i).clone().lerp(c.centre, 0.35));
      const pick = group[Math.floor(rng() * group.length)], mean = group.reduce((s, c) => [s[0] + c.colour[0] / group.length, s[1] + c.colour[1] / group.length, s[2] + c.colour[2] / group.length] as RGB, [0, 0, 0] as RGB), wind = group.reduce((s, c) => [s[0] + c.wind[0] / group.length, 0.7, c.wind[2]] as [number, number, number], [0, 0, 0] as [number, number, number]);
      // Berries and flowers on a few cards must not colour a whole clump.
      let colour = grade(seasonal(mix(mean, whole, 0.8), season, pick.chance, { evergreen, palette, up: 0 }), "storybook", pick.chance);
      if (bloom && rng() < 0.8) colour = rgb(rng.pick(["#f3b9cb", "#f7d3dc", "#eea3bd"]));
      clump(body, points, scale(colour, rng.range(0.9, 1.12) * (evergreen ? 1.2 : season === "summer" ? 1.55 : 1.15)), wind, rng, leaves, Math.min(0.42, cell * 0.34), now.snow > 0, options.coarse);
    }
  }
  return [body, leaves].flatMap((f, i) => (f.position.length ? [f.mesh(i ? "folded-leaves" : "clumps", i === 1)] : []));
}
function bloomHead(facets: Facets, at: THREE.Vector3, size: number, colour: RGB, wind: [number, number, number], rng: Random) {
  const petals = rng.int(5, 6), turn = rng.range(0, 7), up = new THREE.Vector3(rng.range(-0.3, 0.3), 1, rng.range(-0.3, 0.3)).normalize(), x = new THREE.Vector3(1, 0, 0).projectOnPlane(up).normalize(), z = new THREE.Vector3().crossVectors(up, x), spot = (a: number, r: number, h: number) => at.clone().addScaledVector(x, Math.cos(a) * r).addScaledVector(z, Math.sin(a) * r).addScaledVector(up, h), w: [number, number, number] = [wind[0], 0.8, wind[2]];
  for (let k = 0; k < petals; k++) { const a = turn + (k / petals) * Math.PI * 2, d = Math.PI / petals; facets.triangle(spot(a, 0, 0), spot(a, size, size * 0.35), spot(a - d * 0.9, size * 0.6, size * 0.12), colour, [w]); facets.triangle(spot(a, 0, 0), spot(a + d * 0.9, size * 0.6, size * 0.12), spot(a, size, size * 0.35), scale(colour, 0.8), [w]); }
  for (let k = 0; k < 4; k++) facets.triangle(spot(turn + k * 1.571, size * 0.2, size * 0.08), spot(turn, 0, size * 0.32), spot(turn + (k + 1) * 1.571, size * 0.2, size * 0.08), rgb("#f2c14a"), [w]);
}

/** A grown climber in any style and season. */
export function dressClimber(climber: Climber, options: DressOptions & ClimberMeshOptions): THREE.Group {
  const { style, season, finishes, age = climber.age, level = 0 } = options, solidLeaves = style === "storybook", plain = climberMesh(climber, { age, level: solidLeaves ? Math.min(2, level + 1) as 1 | 2 : level, season, leaves: !solidLeaves });
  const group = dress(plain, { ...options, key: climber.name });
  group.name = climber.name; group.userData = { ...plain.userData };
  for (const node of group.children) { const from = plain.children.find((c) => c.name === node.name); if (from) node.userData = { ...node.userData, ...from.userData }; }
  const leafMesh = group.children.find((c) => (c as THREE.Mesh).isMesh && ((c as THREE.Mesh).material as THREE.Material).name === "vegetation-leaves") as THREE.Mesh | undefined;
  if (leafMesh) {
    const own = leafMesh.material as THREE.MeshStandardMaterial;
    own.userData.leaf = true;
    if (style !== "natural") { // The atlas is neutral, so the style's colours go into the vertices.
      const { color } = leafMesh.geometry.attributes, values: number[] = [];
      for (let i = 0; i < color.count; i++) { const c = grade([color.getX(i) * LEAF_LEVEL, color.getY(i) * LEAF_LEVEL, color.getZ(i) * LEAF_LEVEL], style, ((Math.floor(i / 5) * 0.618) % 1)), k = style === "ink" ? 1 : 1 / LEAF_LEVEL; values.push(c[0] * k, c[1] * k, c[2] * k, 1); }
      leafMesh.geometry.setAttribute("color", paint(values, 4));
    }
  }
  if (solidLeaves && climber.species.leaf) {
    const { species } = climber, leaf = species.leaf!, now = SEASONS[season], facets = new Facets(), beads = new Facets(), rng = random(`${climber.seed}/solid`), share = (leaf.cell === "pinnate" || leaf.cell === "creeper" ? 0.44 : leaf.size[1] < 0.12 ? 0.24 : 0.36) / (level * 1.6 + 1), aim = new THREE.Vector3(), base = new THREE.Vector3(), shape = leaf.cell === "ivy" ? "ivy" : leaf.cell === "heart" ? "heart" : "oval";
    for (const site of climber.leaves) {
      if (site.born >= age) break;
      if ((site.shade * 13.7) % 1 >= share || (species.autumn && (site.shade * 29.3) % 1 >= now.leaves)) continue;
      const grown = 0.2 + 0.8 * smooth(0, 0.07, age - site.born), size = site.size * grown * (leaf.cell === "pinnate" ? 1.35 : 1.95) * (level ? 1.2 + level * 0.25 : 1);
      aim.subVectors(site.tip, site.base).normalize(); base.copy(site.foot).lerp(site.base, grown).addScaledVector(site.normal, 0.008 + size * 0.08);
      let c = leafColour(climber, site, age);
      if (species.autumn && now.turn > 0) c = mix(c, rgb(species.autumn[Math.floor(site.shade * species.autumn.length)]), Math.min(1, now.turn * 1.1 - (1 - site.light) * 0.35));
      if (now.snow > 0 && site.normal.y > 0.3 && site.light > 0.3) c = mix(c, [0.86, 0.9, 0.97], smooth(0.3, 0.6, site.normal.y));
      c = grade(scale(c, 1.25), "storybook", site.shade);
      const wind: [number, number, number] = [Math.min(1, site.free / 1.2), 0.8, site.free > 0 ? site.phase : (site.shade * 5.7) % 1], side = new THREE.Vector3().crossVectors(aim, site.normal);
      if (leaf.cell === "creeper") for (const [angle, k] of [[-1.35, 0.5], [1.35, 0.5], [-0.68, 0.72], [0.68, 0.72], [0, 0.88]]) folded(facets, "oval", base, aim.clone().multiplyScalar(Math.cos(angle)).addScaledVector(side, Math.sin(angle)), site.normal, size * 0.62 * k, scale(c, 0.94 + 0.1 * k), wind, 0.2, 1.15);
      else if (leaf.cell === "pinnate") { for (let k = 0; k < 4; k++) for (const s of [-1, 1]) folded(facets, "oval", base.clone().addScaledVector(aim, size * (0.15 + k * 0.2)).addScaledVector(site.normal, -size * 0.2 * (0.15 + k * 0.2) ** 2), aim.clone().multiplyScalar(0.55).addScaledVector(side, s * 0.85).normalize(), site.normal, size * 0.33, c, wind, 0.25, 0.85); folded(facets, "oval", base.clone().addScaledVector(aim, size * 0.78).addScaledVector(site.normal, -size * 0.12), aim, site.normal, size * 0.36, scale(c, 1.08), wind, 0.25, 0.85); }
      else folded(facets, shape, base, aim, site.normal, size, c, wind, 0.16, leaf.aspect);
    }
    if (species.bloom && now.bloom === species.bloom.season) for (const site of climber.blooms) {
      if (site.born >= age - 0.06) continue;
      const wind: [number, number, number] = [Math.min(1, (site.free + 0.2) / 1.2), 0.5, site.phase], colour = grade(rgb(species.bloom.colours[site.tint % species.bloom.colours.length]), "storybook", 0.5);
      if (species.bloom.cell !== "raceme") { bloomHead(facets, site.base, site.size * 0.75, colour, wind, rng); continue; }
      // A chain of faceted beads, large at the top and dark at the tip.
      const beadsIn = 9;
      for (let k = 0; k < beadsIn; k++) for (let j = 0; j < (k < beadsIn - 2 ? 3 : 1); j++) {
        const d = k / beadsIn, a = j * 2.094 + k * 1.1 + site.tint, r = site.size * 0.13 * (1.1 - d), ring = k < beadsIn - 2 ? site.size * 0.13 * (1.05 - d * 0.8) : 0, c = site.base.clone().add(new THREE.Vector3(Math.cos(a) * ring, -site.size * (0.06 + d * 0.94), Math.sin(a) * ring)), body = mix(colour, rgb("#6a45c0"), d * 0.55);
        const v = [[1, 0, 0], [0, 0, 1], [-1, 0, 0], [0, 0, -1]].map(([x, , z]) => c.clone().add(new THREE.Vector3(x * r * 0.8, 0, z * r * 0.8))), top = c.clone().add(new THREE.Vector3(0, r * 0.8, 0)), low = c.clone().add(new THREE.Vector3(0, -r * 1.15, 0));
        for (let q = 0; q < 4; q++) { const [m, n] = [v[q], v[(q + 1) % 4]]; beads.triangle(top, n, m, tone(body, 0.7 - q * 0.1), [wind]); beads.triangle(low, m, n, scale(body, 0.68), [wind]); }
      }
    }
    if (facets.position.length) group.add(facets.mesh(`${climber.name}-leaves`, true));
    if (beads.position.length) group.add(beads.mesh(`${climber.name}-flowers`, false));
  }
  return group;
}
void BARK_LEVEL;
