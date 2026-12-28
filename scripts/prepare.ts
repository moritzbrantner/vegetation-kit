#!/usr/bin/env bun
// The texture workshop. It turns pinned CC0 scans and the atlases of the asset-tooling bundles into the `scans` source:
// one leaf atlas for everything that grows here, sharper drop-in atlases for the shipped trees and bushes, and a painted
// and a drawn version of every plant and stone texture. Layouts never change, so meshes keep their UVs.
//
//   bun scripts/prepare.ts [--only name,…]     writes .work/scans/dist/kit and .work/scans.tar
import { existsSync } from "node:fs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { NodeIO } from "@gltf-transform/core";
import { ALL_EXTENSIONS } from "@gltf-transform/extensions";
import { defineKit, random, readGlb, type MadePiece } from "@moritzbrantner/asset-kit-core";
import * as THREE from "three";
import { sources } from "../kit.sources.ts";
import { ATLAS, CELLS, type CellName } from "../src/atlas.ts";
import { windData, windWeights, grassWind } from "../src/wind.ts";
import { Canvas, lay, leavesOf, neutral, petal, shoot, type Sprite, twig } from "./leaves.ts";
import { ink, noise, painterly } from "./looks.ts";
import { ambient, haven, savePins } from "./pins.ts";
import { bleed, blur, ktx, Pixels } from "./pixels.ts";
import { buildKit, checkKit } from "../node_modules/@moritzbrantner/asset-kit-core/src/build.ts";
import { openSource } from "../node_modules/@moritzbrantner/asset-kit-core/src/sources.ts";

const root = join(import.meta.dir, ".."), work = join(root, ".work"), textures = join(work, "textures");
await mkdir(textures, { recursive: true });
const only = Bun.argv.find((a) => a.startsWith("--only="))?.slice(7).split(",");
const preview = Bun.argv.includes("--preview");
type Look = "natural" | "painterly" | "ink";
type Maps = { colour: string; normal?: string; rough?: string };
type Finish = { material: string; group: string; cutout: boolean; ragged?: boolean; maps: Partial<Record<Look, Maps>>; table?: string };
const finishes: Finish[] = [];

/** Mean colour per square of an atlas, for styles that replace leaves by solid shapes. */
function colourTable(image: Pixels, size = 32) {
  const out = new Uint8Array(size * size * 4), sx = image.width / size, sy = image.height / size;
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const sum = [0, 0, 0]; let n = 0, all = 0;
    for (let py = Math.floor(y * sy); py < (y + 1) * sy; py += 2) for (let px = Math.floor(x * sx); px < (x + 1) * sx; px += 2) { const i = (py * image.width + px) * 4; all++; if (image.data[i + 3] > 0.5) { n++; for (let k = 0; k < 3; k++) sum[k] += image.data[i + k]; } }
    out.set([...sum.map((v) => Math.round((v / Math.max(n, 1)) * 255)), Math.round((n / all) * 255)], (y * size + x) * 4);
  }
  return Buffer.from(out).toString("base64");
}
/** Write the natural maps and both derived looks of one material. */
async function finish(material: string, group: string, input: { colour: Pixels; normal?: Pixels; rough?: Pixels; cutout: boolean; scale: number; replaces?: boolean; tile?: boolean; hatch?: number; inkColour?: number; /** Relief that eats into the rim. */ ragged?: Float32Array; pen?: number }) {
  const { colour, normal, rough, cutout, scale, ragged } = input, entry: Finish = { material, group, cutout, ...(ragged ? { ragged: true } : {}), maps: {}, table: cutout ? colourTable(colour) : undefined };
  finishes.push(entry);
  // A quick look without the slow encoder: the first materials as pictures, then stop.
  if (preview) { await mkdir(join(work, "preview"), { recursive: true }); if (ragged) for (let i = 0; i < ragged.length; i++) colour.data[i * 4 + 3] = ragged[i]; await colour.save(join(work, "preview", `${material}.png`)); await normal?.save(join(work, "preview", `${material}.normal.png`)); console.log(material); return; }
  const file = (look: string, map: string) => join(textures, `${material}.${look}.${map}.ktx2`);
  const make = async (path: string, build: () => Pixels, kind: "colour" | "cutout" | "ragged" | "normal" | "data", quality?: number) => { if (!existsSync(path) || only?.some((o) => material.includes(o))) await ktx(build(), path, kind, quality); return path; };
  const kind = cutout ? "cutout" : ragged ? "ragged" : "colour", seal = (p: Pixels) => { if (ragged) for (let i = 0; i < ragged.length; i++) p.data[i * 4 + 3] = ragged[i]; return cutout ? bleed(p) : p; };
  const jobs: Promise<unknown>[] = [];
  const add = (path: string, build: () => Pixels, how: "colour" | "cutout" | "ragged" | "normal" | "data", quality?: number) => { jobs.push(make(path, build, how, quality)); return path; };
  if (input.replaces !== false) entry.maps.natural = {
    colour: add(file("natural", "colour"), () => seal(colour.clone()), kind, 220),
    // Small herbs do with a small normal map, and bark on a tree with half of one.
    ...(normal ? { normal: group === "scans" ? add(file("natural", "normal"), () => normal, "data", 230) : add(file("natural", "normal"), () => (/_Bark$/.test(material) ? half(normal) : normal), "normal") } : {}),
    ...(rough ? { rough: add(file("natural", "rough"), () => rough, "data", 150) } : {}),
  };
  entry.maps.painterly = { colour: add(file("painterly", "colour"), () => seal(painterly(colour, { radius: 5 * scale, cutout, seed: material.length, tile: input.tile })), kind) };
  entry.maps.ink = { colour: add(file("ink", "colour"), () => seal(ink(colour, { scale, cutout, seed: material.length, hatch: input.hatch, tile: input.tile, colour: input.inkColour, pen: input.pen })), kind) };
  // Only a few images are held at once, so a finish waits for its own files.
  await Promise.all(jobs);
  Bun.gc(true);
  console.log(material, `${Math.round(performance.now() / 1000)} s`);
}
const half = (from: Pixels) => { const to = new Pixels(from.width / 2, from.height / 2); for (let y = 0; y < to.height; y++) for (let x = 0; x < to.width; x++) for (let k = 0; k < 4; k++) { const at = (dx: number, dy: number) => from.data[((y * 2 + dy) * from.width + x * 2 + dx) * 4 + k]; to.data[(y * to.width + x) * 4 + k] = (at(0, 0) + at(1, 0) + at(0, 1) + at(1, 1)) / 4; } return to; };
const roughOf = (canvas: Canvas) => { const p = new Pixels(canvas.width, canvas.height); for (let i = 0; i < canvas.rough.length; i++) p.data.set([1, Math.min(1, Math.max(0.3, canvas.rough[i])), 0, 1], i * 4); return p; };
const gradedRough = (p: Pixels, low = 0.35) => { const out = new Pixels(p.width, p.height); for (let i = 0; i < p.data.length; i += 4) out.data.set([1, Math.max(low, p.data[i]), 0, 1], i); return out; };

// ---- Leaves, cut from the scans ----
const [ivyGreen, ivyDark, toothed, heart, round, oakLeaf, lance, broad, glossy, maple, oakLitter] = await Promise.all([
  leavesOf("LeafSet029", 3, 3, "left"), leavesOf("LeafSet017", 2, 3, "down"), leavesOf("LeafSet014", 3, 2, "down"), leavesOf("LeafSet023", 2, 3, "left"), leavesOf("LeafSet024", 3, 3, "down"), leavesOf("LeafSet016", 3, 2, "down"),
  leavesOf("LeafSet018", 3, 1, "down"), leavesOf("LeafSet009", 3, 2, "down"), leavesOf("LeafSet022", 3, 2, "down"), leavesOf("LeafSet028", 4, 4, "left"), leavesOf("LeafSet030", 4, 4, "right"),
]);
const pale = (list: Sprite[], level?: number, hue?: number) => list.map((s) => neutral(s, level, hue));
const N = { ivy: pale(ivyGreen.slice(0, 7)), ivyDark: pale(ivyDark, 0.7), toothed: pale(toothed), heart: pale(heart), round: pale(round), oak: pale(oakLeaf), lance: pale(lance), broad: pale(broad), glossy: pale(glossy) };
const petals = [petal(0.1, 0.72), petal(0.02, 0.55)];

async function climberAtlas() {
  const canvas = new Canvas(ATLAS.size, ATLAS.size), px = ATLAS.size / ATLAS.columns, rng = random("climber atlas");
  const cell = (name: CellName, n: number) => { const c = CELLS[name], [x, y] = c.at[n]; return [x * px, y * px, (x + c.width) * px, (y + c.height) * px]; };
  const whole = (name: CellName, n: number, sprite: Sprite) => { const [x0, y0, x1, y1] = cell(name, n); lay(canvas, sprite, { x: (x0 + x1) / 2, y: y1 - 5, angle: 0, length: y1 - y0 - 10 }, [x0, y0, x1, y1]); };
  [...N.ivy.slice(0, 5), ...[N.ivyDark[0], N.ivyDark[2], N.ivyDark[3]]].forEach((s, i) => whole("ivy", i, s));
  N.heart.slice(0, 4).forEach((s, i) => whole("heart", i, s));
  N.round.slice(0, 4).forEach((s, i) => whole("oval", i, s));
  [maple[4], maple[1], maple[9], maple[14]].forEach((s, i) => whole("maple", i, s));
  [oakLitter[0], oakLitter[4], oakLitter[9], oakLitter[14]].forEach((s, i) => whole("litter", i, s));
  petals.forEach((s, i) => whole("petal", i, s));
  const stalk = [0.42, 0.36, 0.3];
  for (let n = 0; n < 4; n++) { // Five leaflets from one joint.
    const box = cell("creeper", n), [x0, , x1, y1] = box, w = x1 - x0, x = (x0 + x1) / 2, y = y1 - w * 0.25;
    twig(canvas, [[x, y1 - 4], [x + rng.range(-2, 2), y]], w * 0.011, w * 0.009, stalk, box);
    for (const [k, angle] of ([[0, -1.95], [1, 1.95], [2, -0.98], [3, 0.98], [4, 0]] as const)) lay(canvas, rng.pick(N.toothed), { x: x + Math.sin(angle) * 3, y: y - Math.cos(angle) * 3, angle: angle + rng.range(-0.08, 0.08), length: w * (k < 2 ? 0.42 : k < 4 ? 0.56 : 0.68) * rng.range(0.94, 1.04), flip: rng() < 0.5, shade: rng.range(0.9, 1.06), tilt: [Math.sin(angle) * 0.22, rng.range(-0.1, 0.15)], shadow: 0.3, stretch: 1.12 }, box);
  }
  for (let n = 0; n < 4; n++) { // Pairs of leaflets along a stalk.
    const box = cell("pinnate", n), [x0, y0, x1, y1] = box, w = x1 - x0, h = y1 - y0, bend = rng.range(-0.05, 0.05);
    const at = (t: number): [number, number] => [(x0 + x1) / 2 + bend * w * Math.sin(t * Math.PI), y1 - 5 - t * h * 0.74];
    twig(canvas, Array.from({ length: 9 }, (_, k) => at(k / 8)), w * 0.013, w * 0.006, stalk, box);
    for (let k = 0; k < 6; k++) for (const side of [-1, 1]) { const [x, y] = at(0.14 + (k / 5.4) * 0.86); lay(canvas, rng.pick(N.lance), { x, y, angle: side * rng.range(1.05, 1.25) * (1 - k * 0.055), length: w * 0.47 * (0.82 + 0.3 * Math.sin((k / 5) * 2.4)), flip: rng() < 0.5, shade: rng.range(0.86, 1.05), tilt: [side * 0.2, rng.range(-0.05, 0.2)], shadow: 0.25, stretch: 1.05 }, box); }
    const [x, y] = at(1); lay(canvas, N.lance[1], { x, y, angle: rng.range(-0.08, 0.08), length: w * 0.5, shadow: 0.25 }, box);
  }
  for (let n = 0; n < 2; n++) { // A hanging cluster of pea flowers, drawn with its stalk at the bottom like every cell.
    const box = cell("raceme", n), [x0, y0, x1, y1] = box, w = x1 - x0, h = y1 - y0;
    twig(canvas, [[(x0 + x1) / 2, y1 - 3], [(x0 + x1) / 2, y0 + h * 0.1]], w * 0.012, w * 0.004, [0.5, 0.48, 0.4], box);
    for (let k = 0; k < 150; k++) {
      const t = Math.pow(k / 149, 0.9), reach = w * 0.4 * Math.pow(Math.sin(Math.PI * Math.min(1, 0.18 + 0.8 * t)), 0.8) * (1 - t * 0.55), angle = rng.range(-1, 1), x = (x0 + x1) / 2 + angle * reach, y = y1 - h * (0.05 + 0.88 * t);
      const size = w * 0.17 * (1 - t * 0.5) * rng.range(0.85, 1.15);
      lay(canvas, petals[0], { x, y, angle: angle * 1.3 + rng.range(-0.5, 0.5), length: size, shade: rng.range(0.82, 1.08), tilt: [angle * 0.5, 0.2], shadow: 0.35 }, box);
      lay(canvas, petals[1], { x, y: y + size * 0.1, angle: angle + Math.PI * rng.range(0.7, 1.3), length: size * 0.62, shade: rng.range(0.62, 0.8), tilt: [angle * 0.4, -0.2], shadow: 0.3 }, box);
    }
  }
  const flower = (x: number, y: number, size: number, tint: number[], box: number[]) => {
    const turn = rng.range(0, Math.PI * 2);
    for (let k = 0; k < 5; k++) { const a = turn + (k / 5) * Math.PI * 2; lay(canvas, petals[0], { x, y, angle: a, length: size, tint, shade: rng.range(0.94, 1.08), tilt: [Math.sin(a) * 0.35, Math.cos(a) * 0.35], shadow: 0.22 }, box); }
    for (let k = 0; k < 9; k++) { const a = rng.range(0, 7), r = size * rng.range(0.1, 0.3); twig(canvas, [[x, y], [x + Math.cos(a) * r, y + Math.sin(a) * r]], size * 0.018, size * 0.035, [0.9, 0.78, 0.38], box); }
  };
  for (let n = 0; n < 4; n++) {
    const box = cell("blossom", n), [x0, y0, x1] = box, w = x1 - x0;
    twig(canvas, [[x0 + w / 2, box[3] - 4], [x0 + w * 0.48, y0 + w * 0.5], [x0 + w * 0.52, y0 + w * 0.2]], w * 0.014, w * 0.008, [0.32, 0.25, 0.2], box);
    for (let k = 0; k < 6; k++) lay(canvas, rng.pick(round), { x: x0 + w * rng.range(0.4, 0.6), y: y0 + w * rng.range(0.4, 0.75), angle: rng.range(-2.2, 2.2), length: w * rng.range(0.22, 0.32), tint: [0.95, 1.15, 0.7], shadow: 0.3 }, box);
    for (let k = 0; k < 13; k++) { const a = rng.range(0, 7), r = w * 0.32 * Math.sqrt(rng()); flower(x0 + w * 0.5 + Math.cos(a) * r, y0 + w * 0.45 + Math.sin(a) * r, w * rng.range(0.115, 0.15), [1.06, 1.0, 1.02], box); }
  }
  for (let n = 0; n < 2; n++) { const box = cell("flower", n), [x0, y0, x1] = box; flower((x0 + x1) / 2, y0 + (x1 - x0) / 2, (x1 - x0) * 0.47, [1.08, 1.05, 1.05], box); }
  shoot(canvas, cell("ivyCluster", 0), N.ivy, rng, { size: 0.24, count: 46, twigs: 7, spread: 0.8 });
  shoot(canvas, cell("ivyCluster", 1), [...N.ivy, ...N.ivyDark], rng, { size: 0.22, count: 52, twigs: 8, spread: 0.8 });
  shoot(canvas, cell("creeperCluster", 0), N.toothed, rng, { size: 0.2, count: 66, twigs: 8, spread: 0.9 });
  shoot(canvas, cell("ovalCluster", 0), N.round, rng, { size: 0.17, count: 80, twigs: 9 });
  await finish("vegetation-leaves", "climbers", { colour: canvas.colour, normal: canvas.normal, rough: roughOf(canvas), cutout: true, scale: 1.15, pen: 4.2 });
}

// ---- Sharper atlases for the shipped trees and bushes, in their own layout ----
const open = new Map<string, Awaited<ReturnType<typeof openSource>>>();
async function bundle(name: string) { let o = open.get(name); if (!o) open.set(name, o = await openSource(sources.find((s) => s.name === name)!, root)); return o; }
/** The images behind one material of a bundle, decoded. */
async function atlasOf(source: string, key: string, material: string, scale = 1) {
  const o = await bundle(source), entry = o.entries.find((e) => e.key === key && e.level === "lod0")!, text = JSON.parse(await readFile(join(o.directory, entry.path), "utf8"));
  const m = text.materials.find((x: any) => x.name === material);
  if (!m) throw new Error(`${key} has no material ${material}`);
  const read = async (slot: any) => {
    if (!slot) return undefined;
    const t = text.textures[slot.index], image = text.images[t.extensions?.KHR_texture_basisu?.source ?? t.source], path = join(o.directory, dirname(entry.path), image.uri), png = join(work, "decoded", `${image.uri.split("/").at(-1)}.png`);
    if (!existsSync(png)) { await mkdir(dirname(png), { recursive: true }); const run = Bun.spawnSync(["ktx", "extract", "--transcode", "rgba8", "--level", "0", path, png]); if (run.exitCode) throw new Error(String(run.stderr)); }
    const p = await Pixels.load(png);
    return scale === 1 ? p : await Pixels.load(png, p.width * scale, p.height * scale);
  };
  return { colour: (await read(m.pbrMetallicRoughness?.baseColorTexture))!, normal: await read(m.normalTexture), rough: await read(m.pbrMetallicRoughness?.metallicRoughnessTexture) };
}
type Grow = { leaves: Sprite[]; size: number; count: number; twigs: number; spread?: number };
async function twigAtlas(source: string, key: string, material: string, group: string, columns: number, rows: number, cells: Record<string, Grow>, scale: number) {
  const old = await atlasOf(source, key, material, 2), { colour: base } = old, canvas = new Canvas(base.width, base.height), rng = random(material), w = base.width / columns, h = base.height / rows, gutter = 18;
  canvas.colour.data.set(base.data);
  if (old.normal) canvas.normal.data.set(old.normal.data);
  const soft = blur(base.channel(3), base.width, base.height, w * 0.045);
  for (const [name, grow] of Object.entries(cells)) {
    const [column, row] = name.split(",").map(Number), box = [column * w + gutter, row * h + gutter, (column + 1) * w - gutter, (row + 1) * h - gutter];
    const mean = [0, 0, 0]; let n = 0;
    for (let y = row * h; y < (row + 1) * h; y++) for (let x = column * w; x < (column + 1) * w; x++) { const i = (y * base.width + x) * 4; if (base.data[i + 3] > 0.6) { n++; for (let k = 0; k < 3; k++) mean[k] += base.data[i + k]; } canvas.colour.data.set([0, 0, 0, 0], i); canvas.normal.data.set([0.5, 0.5, 1, 1], i); }
    // The new leaves average to the old cell's colour, so the kit's vertex colours stay right.
    const tint = mean.map((v) => Math.min(1.3, v / n / 0.7));
    shoot(canvas, box, grow.leaves, rng, { ...grow, tint, stem: tint.map((v) => v * 0.36), inside: (x, y) => soft[Math.min(base.height - 1, Math.floor(box[1] + y * (box[3] - box[1]))) * base.width + Math.min(base.width - 1, Math.floor(box[0] + x * (box[2] - box[0])))] > 0.1 });
  }
  even(canvas.colour, Object.keys(cells).map((name) => { const [column, row] = name.split(",").map(Number); return [column * w, row * h, (column + 1) * w, (row + 1) * h]; }));
  await finish(material, group, { colour: canvas.colour, normal: canvas.normal, rough: roughOf(canvas), cutout: true, scale });
}
/** Bring each cell to the same mean, so that no leaf burns out to white, and keep the hue of its own scan small. The kit's vertex colours do the rest. */
function even(image: Pixels, boxes: number[][], target = 0.6) {
  for (const [x0, y0, x1, y1] of boxes) {
    const mean = [0, 0, 0]; let n = 0;
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) { const i = (y * image.width + x) * 4; if (image.data[i + 3] > 0.5) { n++; for (let k = 0; k < 3; k++) mean[k] += image.data[i + k]; } }
    if (!n) continue;
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
      const i = (y * image.width + x) * 4, own = [0, 1, 2].map((k) => image.data[i + k] / Math.max(0.05, mean[k] / n)), light = (own[0] + own[1] + own[2]) / 3;
      for (let k = 0; k < 3; k++) { const v = light * 0.55 + own[k] * 0.45; image.data[i + k] = Math.min(1, target * (v > 1 ? 1 + (v - 1) * 0.8 : v)); }
    }
  }
}
/** Replace the cells of a bark atlas with scans, keep each cell's colour and any moss, and wrap the gutters. */
async function barkAtlas(source: string, key: string, material: string, group: string, columns: number, rows: number, cells: Record<string, { scan: string; repeat?: number; relief?: number; keep?: number; moss?: boolean }>, larger = 2) {
  const { colour: base } = await atlasOf(source, key, material, larger), colour = base.clone(), normal = new Pixels(base.width, base.height).fill(0.5, 0.5, 1, 1), rough = new Pixels(base.width, base.height).fill(1, 0.92, 0, 1), w = base.width / columns, h = base.height / rows, gutter = 32;
  const mossMap = await ambient("Moss003"), moss = { c: await Pixels.load(mossMap("Color"), 1024), n: await Pixels.load(mossMap("NormalGL"), 1024) };
  for (const [name, { scan, repeat = 1, relief = 1, keep = 0, moss: mossy }] of Object.entries(cells)) {
    const [column, row] = name.split(",").map(Number), map = await ambient(scan), c = await Pixels.load(map("Color"), 1024), n = await Pixels.load(map("NormalGL"), 1024), r = await Pixels.load(map("Roughness"), 1024);
    let grey = 0; const light = c.luminance(); for (const v of light) grey += v / light.length;
    const mean = [0, 0, 0]; let count = 0;
    const green = (i: number) => mossy && base.data[i + 1] > base.data[i] * 1.12 && base.data[i + 1] > base.data[i + 2] * 1.3;
    for (let y = row * h; y < (row + 1) * h; y++) for (let x = column * w; x < (column + 1) * w; x++) { const i = (y * base.width + x) * 4; if (!green(i)) { count++; for (let k = 0; k < 3; k++) mean[k] += base.data[i + k]; } }
    const inner = w - gutter * 2, a = [0, 0, 0, 0], b = [0, 0, 0, 0], d = [0, 0, 0, 0];
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = ((row * h + y) * base.width + column * w + x) * 4, wrap = (v: number) => (((v % 1) + 1) % 1) * 1024, sx = wrap(((x - gutter) / inner) * repeat), sy = wrap(((y - gutter) / inner) * repeat);
      if (green(i)) { moss.c.at(sx * 0.7, sy * 0.7, a); moss.n.at(sx * 0.7, sy * 0.7, b); colour.data.set([a[0] * 1.15, a[1] * 1.12, a[2] * 1.05], i); normal.data.set([b[0], b[1], b[2]], i); rough.data.set([1, 0.95, 0], i); continue; }
      c.at(sx, sy, a); n.at(sx, sy, b); r.at(sx, sy, d);
      const l = (a[0] * 0.299 + a[1] * 0.587 + a[2] * 0.114) / grey;
      for (let k = 0; k < 3; k++) { const own = a[k] / grey, target = mean[k] / count, scanned = target * (l * 0.7 + own * 0.3); colour.data[i + k] = Math.min(1, scanned * (1 - keep) + base.data[i + k] * (0.55 + 0.45 * l) * keep); }
      normal.data.set([(b[0] - 0.5) * relief + 0.5, (b[1] - 0.5) * relief + 0.5, b[2]], i);
      rough.data.set([1, Math.max(0.6, d[0]), 0], i);
    }
  }
  await finish(material, group, { colour, normal, rough, cutout: false, scale: 1.2, hatch: 0.8 });
}
async function tile(material: string, group: string, scan: string, options: { grey?: boolean; size?: number; level?: number; ragged?: boolean; calm?: number } = {}) {
  const map = await ambient(scan), size = options.size ?? 1024, colour = await Pixels.load(map("Color"), size), normal = await Pixels.load(map("NormalGL"), size), rough = gradedRough(await Pixels.load(map("Roughness"), size), 0.5);
  if (options.grey) { const l = colour.luminance(); let mean = 0; for (const v of l) mean += v / l.length; for (let i = 0; i < l.length; i++) for (let k = 0; k < 3; k++) colour.data[i * 4 + k] = Math.min(1, ((l[i] * 0.75 + colour.data[i * 4 + k] * 0.25) / mean) * (options.level ?? 0.62)); }
  if (options.calm) { const l = colour.luminance(); for (let i = 0; i < l.length; i++) for (let k = 0; k < 3; k++) colour.data[i * 4 + k] += (l[i] * [1.04, 1, 0.8][k] - colour.data[i * 4 + k]) * options.calm; }
  let ragged: Float32Array | undefined;
  if (options.ragged) {
    // Bright tufts stand high and hold on longest at the rim.
    const l = colour.luminance(), fine = blur(l, size, size, 2.5, true), wide = blur(l, size, size, 24, true);
    let spread = 0; for (let i = 0; i < l.length; i++) spread += (fine[i] - wide[i]) ** 2 / l.length;
    ragged = fine.map((v, i) => Math.min(1, Math.max(0.5, 0.76 + ((v - wide[i]) / Math.sqrt(spread)) * 0.12)));
  }
  await finish(material, group, { colour, normal, rough, cutout: false, scale: 1.1, tile: true, hatch: 0.7, ragged });
}
/** Only the painted and drawn looks: the shipped natural maps are already good. */
async function derived(source: string, key: string, material: string, group: string, options: { cutout: boolean; scale?: number; hatch?: number; grow?: number; inkColour?: number }) {
  const { colour } = await atlasOf(source, key, material, options.grow ?? 1);
  await finish(material, group, { colour, cutout: options.cutout, scale: options.scale ?? 1, replaces: false, hatch: options.hatch, inkColour: options.inkColour });
}

await climberAtlas();
await tile("vegetation-bark", "climbers", "Bark002", { grey: true });
await tile("vegetation-root", "climbers", "Bark003", { grey: true });
await tile("vegetation-moss", "climbers", "Moss003", { ragged: true, calm: 0.28 });
await tile("vegetation-snow", "climbers", "Snow010A", { ragged: true });
if (preview) process.exit(0);
await tile("vegetation-ground", "ground", "Ground037");
await tile("vegetation-soil", "ground", "Ground068");
const G = "greyhaven-trees", trees = { oak: { leaves: N.oak, size: 0.108, count: 250, twigs: 17 }, beech: { leaves: N.round, size: 0.092, count: 310, twigs: 18 }, birch: { leaves: N.toothed, size: 0.074, count: 330, twigs: 18 }, alder: { leaves: N.broad, size: 0.09, count: 300, twigs: 17 } };
await twigAtlas(G, `${G}.kit.oak`, "Greyhaven_Trees_Leaves", "trees", 4, 2, { "0,1": trees.oak, "1,1": trees.oak, "2,1": trees.beech, "3,1": trees.beech, "0,0": trees.birch, "1,0": trees.birch, "2,0": trees.alder, "3,0": trees.alder }, 0.9);
await barkAtlas(G, `${G}.kit.oak`, "Greyhaven_Trees_Bark", "trees", 2, 2, { "0,1": { scan: "Bark001" }, "1,1": { scan: "Bark010", relief: 0.8 }, "0,0": { scan: "Bark010", relief: 0.7, keep: 0.75 } });
await twigAtlas("village-garden", "village-garden.kit.apple", "Village_Garden_Leaves", "trees", 4, 2, { "0,1": { ...trees.beech, size: 0.1 }, "1,1": { ...trees.beech, size: 0.1 }, "2,1": { leaves: N.glossy, size: 0.1, count: 270, twigs: 17 }, "3,1": { leaves: N.glossy, size: 0.1, count: 270, twigs: 17 }, "0,0": trees.birch, "1,0": trees.birch }, 0.9);
await barkAtlas("village-garden", "village-garden.kit.apple", "Village_Garden_Bark", "trees", 2, 2, { "0,1": { scan: "Bark001" }, "1,1": { scan: "Bark007", relief: 0.9 }, "0,0": { scan: "Bark010", relief: 0.7, keep: 0.75 } });
await twigAtlas("greyhaven-old-growth", "greyhaven-old-growth.kit.ancient-oak", "Greyhaven_Old_Growth_Foliage", "old-growth", 4, 4, { "0,3": { ...trees.oak, size: 0.115, count: 230, twigs: 16 }, "1,3": { ...trees.oak, size: 0.115, count: 230, twigs: 16 }, "2,3": { ...trees.beech, size: 0.1, count: 270, twigs: 16 }, "3,3": { ...trees.beech, size: 0.1, count: 270, twigs: 16 } }, 0.9);
await barkAtlas("greyhaven-old-growth", "greyhaven-old-growth.kit.ancient-oak", "Greyhaven_Old_Growth_Bark", "old-growth", 4, 2, { "0,1": { scan: "Bark001" }, "1,1": { scan: "Bark010", moss: true }, "2,1": { scan: "Bark014" }, "3,1": { scan: "Bark002", moss: true }, "0,0": { scan: "Bark002", moss: true }, "1,0": { scan: "Rock064", repeat: 0.5, moss: true } }, 1.5);
const bush = "woodland-bushes", hedge = { bramble: { leaves: N.toothed, size: 0.17, count: 100, twigs: 12 }, hawthorn: { leaves: N.oak, size: 0.125, count: 170, twigs: 14 }, elder: { leaves: N.lance, size: 0.17, count: 110, twigs: 13 }, hazel: { leaves: N.broad, size: 0.17, count: 105, twigs: 12 } };
await twigAtlas(bush, `${bush}.kit.hazel-1`, "Leaves_Bush_Woodland", "bushes", 4, 4, { "0,2": hedge.bramble, "1,2": hedge.bramble, "2,2": hedge.hawthorn, "3,2": hedge.hawthorn, "0,3": hedge.hazel, "1,3": hedge.hazel, "2,1": hedge.elder, "3,1": hedge.elder }, 0.9);
await derived("greyhaven-pines", "greyhaven-pines.kit.spruce", "Greyhaven_Pines_Needles", "pines", { cutout: true, scale: 0.8 });
await derived("greyhaven-pines", "greyhaven-pines.kit.spruce", "Greyhaven_Pines_Bark", "pines", { cutout: false });
await derived("greyhaven-meadow", "greyhaven-meadow.kit.flowers-mixed", "Greyhaven_Meadow", "ground", { cutout: true, scale: 0.7 });
await derived("greyhaven-marsh-plants", "greyhaven-marsh-plants.kit.cattails", "Greyhaven_Marsh", "ground", { cutout: true, scale: 0.7 });
await derived("greyhaven-forest-floor", "greyhaven-forest-floor.kit.fern", "Greyhaven_Forest_Floor", "ground", { cutout: true, scale: 0.7 });
await derived("greyhaven-deadwood", "greyhaven-deadwood.kit.log-oak", "Greyhaven_Deadwood", "ground", { cutout: false });
await derived("shrine", "shrine.kit.arch", "shrine-stone", "stone", { cutout: false, scale: 1.1, inkColour: 0.4 });
await derived("shrine", "shrine.kit.fallen-blocks", "shrine-stone-props", "stone", { cutout: false, inkColour: 0.4 });
await derived("monuments", "monuments.kit.statue", (await materialOf("monuments", "monuments.kit.statue"))[0], "stone", { cutout: false, scale: 1.1, inkColour: 0.4 });
await derived("limestone-rocks", "limestone-rocks.kit.block-1", "limestone-rock", "stone", { cutout: false, scale: 1.1, inkColour: 0.4 });
async function materialOf(source: string, key: string) { const o = await bundle(source), e = o.entries.find((x) => x.key === key)!; return (JSON.parse(await readFile(join(o.directory, e.path), "utf8")).materials as { name: string }[]).map((m) => m.name); }

// ---- Scanned plants, one individual per piece ----
type Scan = { id: string; name: string; group: string; scale?: number; height: number; tags: string[]; only?: RegExp };
const plants: Scan[] = [
  { id: "fern_02", name: "fern", group: "Scanned ferns", height: 0.5, tags: ["shade", "fern"] },
  { id: "weed_plant_02", name: "dock", group: "Scanned herbs", scale: 1.9, height: 0.25, tags: ["broadleaf"] },
  { id: "nettle_plant", name: "nettle", group: "Scanned herbs", scale: 3.2, height: 0.7, tags: ["nettle"] },
  { id: "dandelion_01", name: "dandelion", group: "Scanned flowers", scale: 1.25, height: 0.2, tags: ["flower"], only: /_[cde]_/ },
  { id: "celandine_01", name: "celandine", group: "Scanned flowers", scale: 1.2, height: 0.22, tags: ["flower", "shade"] },
  { id: "periwinkle_plant", name: "periwinkle", group: "Scanned flowers", scale: 1.1, height: 0.4, tags: ["flower"], only: /_0[34-6]_/ },
  { id: "shrub_sorrel_01", name: "sorrel", group: "Scanned flowers", scale: 2.2, height: 0.13, tags: ["flower", "shade"], only: /_[abcdef]$/ },
  { id: "grass_medium_01", name: "grass", group: "Scanned grass", scale: 1.5, height: 0.3, tags: ["grass"], only: /_(small|mid|tall|tiny_[ae])/ },
  { id: "grass_medium_02", name: "wild-grass", group: "Scanned grass", scale: 1.4, height: 0.4, tags: ["grass"] },
  { id: "moss_01", name: "moss-sprig", group: "Scanned moss", scale: 1.4, height: 0.05, tags: ["moss"] },
  { id: "tree_stump_01", name: "stump", group: "Scanned wood", height: 0.6, tags: ["wood", "host"] },
];
async function scanned(): Promise<MadePiece[]> {
  const pieces: MadePiece[] = [];
  for (const plant of plants) {
    const files = await haven(plant.id), solid = plant.id === "tree_stump_01";
    const [diff, normalPath, arm] = await Promise.all([files.jpg("diff"), files.jpg("nor_gl"), files.jpg("arm")]);
    const colour = await Pixels.load(diff);
    if (!solid) { const mask = await Pixels.load(await files.alpha(), colour.width, colour.height); for (let i = 0; i < colour.data.length; i += 4) colour.data[i + 3] = mask.data[i]; }
    const material = `scan-${plant.name}`, rough = await Pixels.load(arm);
    for (let i = 0; i < rough.data.length; i += 4) rough.data[i + 2] = 0;
    await finish(material, solid ? "ground" : "scans", { colour, normal: await Pixels.load(normalPath), rough, cutout: !solid, scale: 0.85 });
    // The model names its files relative to itself, so rebuild that folder.
    const directory = join(work, "models", plant.id), name = files.gltf.split("/").at(-1)!, text = JSON.parse(await readFile(files.gltf, "utf8"));
    await mkdir(directory, { recursive: true });
    delete text.images; delete text.textures; delete text.samplers;
    text.materials = [{ name: material, doubleSided: !solid, alphaMode: solid ? "OPAQUE" : "MASK", pbrMetallicRoughness: { metallicFactor: 0 } }];
    for (const mesh of text.meshes) for (const p of mesh.primitives) p.material = 0;
    text.buffers[0].uri = "model.bin";
    await writeFile(join(directory, "model.bin"), await readFile(files.bin));
    await writeFile(join(directory, name), JSON.stringify(text));
    const io = new NodeIO().registerExtensions(ALL_EXTENSIONS), { scene } = await readGlb(await io.writeBinary(await io.read(join(directory, name))));
    const look = materialFor(finishes.at(-1)!, "natural");
    const individuals = scene.children.filter((c) => c.children.length && (!plant.only || plant.only.test(c.name)));
    for (const [i, individual] of individuals.entries()) {
      const model = new THREE.Group();
      model.name = `${plant.name}-${i + 1}`;
      individual.position.set(0, 0, 0);
      individual.scale.multiplyScalar(plant.scale ?? 1);
      individual.updateMatrixWorld(true);
      for (const child of individual.children as THREE.Mesh[]) {
        const mesh = new THREE.Mesh(child.geometry.clone().applyMatrix4(child.matrixWorld), look);
        mesh.name = `${model.name}`;
        tangents(mesh.geometry);
        const drop = mesh.geometry.attributes.position; mesh.geometry.computeBoundingBox();
        if (plant.id === "tree_stump_01") mesh.geometry.translate(0, 0, 0); else if (mesh.geometry.boundingBox!.min.y > 0.01) for (let k = 0; k < drop.count; k++) drop.setY(k, drop.getY(k) - mesh.geometry.boundingBox!.min.y);
        model.add(mesh);
      }
      const wind = grassWind(plant.height);
      if (!solid) windWeights(model, { height: plant.height, seed: i + 1 });
      pieces.push({ key: `scan.${plant.name}-${i + 1}`, title: `${plant.name.replace(/-/g, " ").replace(/^./, (c) => c.toUpperCase())} ${i + 1}`, family: plant.group, tags: plant.tags, model, license: "CC0-1.0", credit: `Poly Haven, ${plant.id}`, collision: "none", ...(solid ? {} : { data: { wind: windData(wind) } }) });
    }
  }
  return pieces;
}
function tangents(geometry: THREE.BufferGeometry) {
  if (geometry.getAttribute("tangent")) return;
  geometry.computeTangents();
  const t = geometry.getAttribute("tangent") as THREE.BufferAttribute;
  for (let i = 0; i < t.count; i++) if (!(Math.hypot(t.getX(i), t.getY(i), t.getZ(i)) > 0.5)) {
    const n = new THREE.Vector3().fromBufferAttribute(geometry.attributes.normal, i), a = Math.abs(n.y) < 0.9 ? new THREE.Vector3(0, 1, 0).cross(n).normalize() : new THREE.Vector3(1, 0, 0);
    t.setXYZW(i, a.x, a.y, a.z, 1);
  }
}

// ---- Pack everything as a small kit of its own ----
const loaded = new Map<string, THREE.Texture>();
const bytes = new Map<string, Uint8Array>();
async function preload() { for (const f of finishes) for (const maps of Object.values(f.maps)) for (const path of Object.values(maps!)) if (!bytes.has(path)) bytes.set(path, new Uint8Array(await readFile(path))); }
function texture(path: string, colour: boolean, repeat: boolean) {
  let t = loaded.get(path);
  if (!t) {
    loaded.set(path, t = new THREE.Texture());
    t.name = path.split("/").at(-1)!.replace(".ktx2", "");
    t.flipY = false;
    if (colour) t.colorSpace = THREE.SRGBColorSpace;
    if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
    Object.defineProperty(t.userData, "image", { enumerable: true, get: () => ({ bytes: bytes.get(path)!, mimeType: "image/ktx2" }) });
  }
  return t;
}
const made = new Map<string, THREE.MeshStandardMaterial>();
function materialFor(finish: Finish, look: Look) {
  const id = `${finish.material}/${look}`, maps = finish.maps[look]!;
  let m = made.get(id);
  if (!m) {
    made.set(id, m = new THREE.MeshStandardMaterial({ name: finish.material, metalness: 0, roughness: maps.rough ? 1 : look === "natural" ? 0.85 : 1, side: finish.cutout ? THREE.DoubleSide : THREE.FrontSide, alphaTest: finish.cutout || finish.ragged ? 0.5 : 0 }));
    m.map = texture(maps.colour, true, !finish.cutout);
    if (maps.normal) m.normalMap = texture(maps.normal, false, !finish.cutout);
    if (maps.rough) m.roughnessMap = texture(maps.rough, false, !finish.cutout);
  }
  return m;
}
function boards(): MadePiece[] {
  const looks: Look[] = ["natural", "painterly", "ink"];
  return looks.flatMap((look) => [...Map.groupBy(finishes.filter((f) => f.maps[look]), (f) => f.group)].map(([group, list]) => {
    const model = new THREE.Group();
    model.name = `finish-${look}-${group}`;
    list.forEach((f, i) => {
      const geometry = new THREE.PlaneGeometry(0.9, 0.9);
      const { uv } = geometry.attributes; for (let k = 0; k < uv.count; k++) uv.setY(k, 1 - uv.getY(k));
      geometry.setAttribute("tangent", new THREE.BufferAttribute(new Float32Array([1, 0, 0, 1, 1, 0, 0, 1, 1, 0, 0, 1, 1, 0, 0, 1]), 4));
      const mesh = new THREE.Mesh(geometry, materialFor(f, look));
      mesh.name = f.material; mesh.position.set((i % 4) - 1.5, 0.5 + Math.floor(i / 4), 0);
      model.add(mesh);
    });
    return { key: `finish.${look}.${group}`, title: `${look.replace(/^./, (c) => c.toUpperCase())}: ${group}`, family: "Texture sets", tags: [look, "texture"], license: "CC0-1.0", credit: "Moritz Brantner, from ambientCG and Poly Haven scans", model, collision: "none" as const,
      data: { look, materials: list.map((f) => f.material), ...(look === "natural" ? { colours: Object.fromEntries(list.filter((f) => f.table).map((f) => [f.material, f.table])) } : {}) } };
  }));
}
const pieces = await (async () => { const list = scanned; await preload(); const p = await list(); await preload(); return [...p, ...boards()]; })();
await savePins();
const scansRoot = join(work, "scans");
await mkdir(scansRoot, { recursive: true });
// The texture tables of cut-outs without a new natural look are still needed by the solid style.
const tables = Object.fromEntries(finishes.filter((f) => f.table).map((f) => [f.material, f.table]));
pieces.find((p) => p.key === "finish.natural.climbers")!.data!.colours = tables;
const kit = defineKit({ name: "vegetation-scans", title: "Vegetation scans", budget: { triangles: 60000, materials: 20, megabytes: 70 }, pieces: async () => pieces });
await buildKit(kit, scansRoot);
const problems = await checkKit(kit, scansRoot);
if (problems.length) { console.error(problems.slice(0, 20).join("\n")); process.exit(1); }
const tar = join(work, "scans.tar"), run = Bun.spawnSync(["tar", "--sort=name", "--mtime=@0", "--owner=0", "--group=0", "--numeric-owner", "-cf", tar, "-C", join(scansRoot, "dist/kit"), "."]);
if (run.exitCode) throw new Error(String(run.stderr));
console.log(tar, new Bun.CryptoHasher("sha256").update(await readFile(tar)).digest("hex"));
void noise;
