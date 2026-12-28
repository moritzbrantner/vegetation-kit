// Cut single leaves out of scans and compose them into cells: whole leaves, compound leaves, twigs and clusters.
import { random, type Random } from "@moritzbrantner/asset-kit-core";
import { ambient } from "./pins.ts";
import { Pixels } from "./pixels.ts";

export const SPRITE = 320;
/** One leaf with its base at the bottom centre and its tip up. */
export type Sprite = { colour: Pixels; normal: Pixels; rough: Float32Array; mean: number[] };
/** Colour, normal and roughness that are painted together. */
export class Canvas {
  colour: Pixels; normal: Pixels; rough: Float32Array;
  constructor(public width: number, public height: number) {
    this.colour = new Pixels(width, height);
    this.normal = new Pixels(width, height).fill(0.5, 0.5, 1, 1);
    this.rough = new Float32Array(width * height).fill(0.6);
  }
}
type Base = "down" | "left" | "right";

/** Clear everything in a cell but its biggest connected shape: neighbours reach over the grid lines. */
function largest(mask: Pixels, x0: number, y0: number, x1: number, y1: number) {
  const w = x1 - x0, h = y1 - y0, label = new Int32Array(w * h), sizes = [0], stack: number[] = [], on = (i: number) => mask.data[((y0 + Math.floor(i / w)) * mask.width + x0 + (i % w)) * 4] > 0.12;
  for (let i = 0; i < w * h; i++) {
    if (label[i] || !on(i)) continue;
    const id = sizes.push(0) - 1;
    label[i] = id; stack.push(i);
    while (stack.length) { const at = stack.pop()!, x = at % w; sizes[id]++; for (const next of [x > 0 ? at - 1 : -1, x < w - 1 ? at + 1 : -1, at - w, at + w]) if (next >= 0 && next < w * h && !label[next] && on(next)) { label[next] = id; stack.push(next); } }
  }
  const best = sizes.indexOf(Math.max(...sizes));
  for (let i = 0; i < w * h; i++) if (label[i] !== best) mask.data[((y0 + Math.floor(i / w)) * mask.width + x0 + (i % w)) * 4] = 0;
}

/** Every leaf of one ambientCG set, straightened. `wide` leaves the leaf's own proportions. */
export async function leavesOf(id: string, columns: number, rows: number, base: Base): Promise<Sprite[]> {
  const map = await ambient(id), size = 1024;
  const [colour, normal, rough, opacity] = await Promise.all([Pixels.load(map("Color"), size), Pixels.load(map("NormalGL"), size), Pixels.load(map("Roughness"), size), Pixels.load(map("Opacity"), size)]);
  const result: Sprite[] = [];
  for (let row = 0; row < rows; row++) for (let column = 0; column < columns; column++) {
    const x0 = Math.round((column / columns) * size), x1 = Math.round(((column + 1) / columns) * size), y0 = Math.round((row / rows) * size), y1 = Math.round(((row + 1) / rows) * size);
    let left = x1, right = x0, top = y1, bottom = y0;
    largest(opacity, x0, y0, x1, y1);
    // Rows and columns with only a few set pixels are dust in the scan.
    const inColumn = new Int32Array(size), inRow = new Int32Array(size);
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) if (opacity.data[(y * size + x) * 4] > 0.5) { inColumn[x]++; inRow[y]++; }
    for (let x = x0; x < x1; x++) if (inColumn[x] > 2) { left = Math.min(left, x); right = Math.max(right, x); }
    for (let y = y0; y < y1; y++) if (inRow[y] > 2) { top = Math.min(top, y); bottom = Math.max(bottom, y); }
    if (right - left < 20 || bottom - top < 20) continue;
    const upright = base === "down", w = upright ? right - left : bottom - top, h = upright ? bottom - top : right - left;
    const scale = Math.max(h, w) / (SPRITE - 6), cx = (left + right) / 2, cy = (top + bottom) / 2;
    const sprite: Sprite = { colour: new Pixels(SPRITE, SPRITE), normal: new Pixels(SPRITE, SPRITE), rough: new Float32Array(SPRITE * SPRITE), mean: [0, 0, 0] };
    const c = [0, 0, 0, 0], n = [0, 0, 0, 0], r = [0, 0, 0, 0], o = [0, 0, 0, 0];
    let weight = 0;
    for (let y = 0; y < SPRITE; y++) for (let x = 0; x < SPRITE; x++) {
      const across = (x + 0.5 - SPRITE / 2) * scale, along = (SPRITE - 3 - y - 0.5) * scale;
      const px = base === "down" ? cx + across : base === "left" ? left + along : right - along;
      const py = base === "down" ? bottom - along : base === "left" ? cy + across : cy - across;
      if (px < left - 1 || px > right + 1 || py < top - 1 || py > bottom + 1) continue;
      opacity.at(px, py, o); colour.at(px, py, c); normal.at(px, py, n); rough.at(px, py, r);
      const i = (y * SPRITE + x) * 4, nx = n[0] * 2 - 1, ny = n[1] * 2 - 1;
      // Turn the relief with the leaf.
      const [tx, ty] = base === "down" ? [nx, ny] : base === "left" ? [-ny, nx] : [ny, -nx];
      sprite.colour.data.set([c[0], c[1], c[2], o[0]], i);
      sprite.normal.data.set([tx, ty, 0, 1], i);
      sprite.rough[i / 4] = r[0];
      if (o[0] > 0.6) { weight++; for (let k = 0; k < 3; k++) sprite.mean[k] += c[k]; }
    }
    sprite.mean = sprite.mean.map((v) => v / weight);
    result.push(sprite);
  }
  return result;
}

/** A petal has no scan, so it is drawn: a broad notched blade with fine veins and a pale foot. */
export function petal(notch: number, width: number): Sprite {
  const sprite: Sprite = { colour: new Pixels(SPRITE, SPRITE), normal: new Pixels(SPRITE, SPRITE), rough: new Float32Array(SPRITE * SPRITE).fill(0.55), mean: [0.86, 0.86, 0.86] };
  for (let y = 0; y < SPRITE; y++) for (let x = 0; x < SPRITE; x++) {
    const t = 1 - (y + 0.5) / SPRITE, s = (x + 0.5) / SPRITE * 2 - 1;
    const half = width * Math.pow(Math.sin(Math.PI * Math.pow(Math.min(t * 0.97 + 0.02, 1), 0.78)), 0.62), edge = half - Math.abs(s);
    const top = 0.96 - notch * Math.exp(-((s / 0.16) ** 2)) - 0.12 * s * s - t;
    const alpha = Math.min(1, Math.max(0, Math.min(edge, top) * SPRITE * 0.4 + 0.5));
    const vein = Math.pow(Math.abs(Math.sin((s / Math.max(half, 0.05)) * 9)), 14) * 0.07 * Math.min(1, t * 2);
    const value = 0.78 + 0.18 * t - vein - 0.1 * Math.exp(-((s / 0.05) ** 2)) * (1 - t);
    const i = (y * SPRITE + x) * 4;
    sprite.colour.data.set([value, value * (0.985 - 0.05 * (1 - t)), value, alpha], i);
    sprite.normal.data.set([-s * 0.5, (0.5 - t) * 0.4, 0, 1], i);
  }
  return sprite;
}

export type Stroke = { x: number; y: number; angle: number; length: number; flip?: boolean; shade?: number; tint?: number[]; tilt?: [number, number]; shadow?: number; stretch?: number };
/** Lay one leaf over what is there. Angle 0 points up the image and grows clockwise. */
export function lay(canvas: Canvas, sprite: Sprite, stroke: Stroke, clip = [0, 0, canvas.width, canvas.height]) {
  const { x, y, angle, length, flip, shade = 1, tint, tilt = [0, 0], stretch = 1 } = stroke;
  const [ax, ay] = [Math.sin(angle), -Math.cos(angle)], [rx, ry] = [Math.cos(angle), Math.sin(angle)];
  const corners = [[-0.5, -0.02], [0.5, -0.02], [-0.5, 1], [0.5, 1]].map(([s, t]) => [x + (rx * s * stretch + ax * t) * length, y + (ry * s * stretch + ay * t) * length]);
  const reach = 3;
  const x0 = Math.max(clip[0], Math.floor(Math.min(...corners.map((c) => c[0])) - reach)), x1 = Math.min(clip[2], Math.ceil(Math.max(...corners.map((c) => c[0])) + reach));
  const y0 = Math.max(clip[1], Math.floor(Math.min(...corners.map((c) => c[1])) - reach)), y1 = Math.min(clip[3], Math.ceil(Math.max(...corners.map((c) => c[1])) + reach));
  const c = [0, 0, 0, 0], n = [0, 0, 0, 0], colour = canvas.colour.data, normal = canvas.normal.data;
  const taps = Math.min(4, Math.max(1, Math.round(SPRITE / length)));
  const sample = (px: number, py: number) => {
    const dx = px - x, dy = py - y, along = (dx * ax + dy * ay) / length, across = ((dx * rx + dy * ry) / length / stretch) * (flip ? -1 : 1);
    if (along < -0.01 || along > 1 || Math.abs(across) > 0.5) return false;
    sprite.colour.at((across + 0.5) * SPRITE, (1 - along) * SPRITE - 3, c);
    return true;
  };
  if (stroke.shadow) for (let py = y0; py < y1; py++) for (let px = x0; px < x1; px++) if (sample(px + 0.5 - length * 0.03, py + 0.5 - length * 0.05)) {
    const i = (py * canvas.width + px) * 4, k = 1 - stroke.shadow * c[3];
    colour[i] *= k; colour[i + 1] *= k; colour[i + 2] *= k;
  }
  for (let py = y0; py < y1; py++) for (let px = x0; px < x1; px++) {
    let a = 0, r = 0, g = 0, b = 0, nx = 0, ny = 0, hits = 0;
    for (let ty = 0; ty < taps; ty++) for (let tx = 0; tx < taps; tx++) {
      if (!sample(px + (tx + 0.5) / taps, py + (ty + 0.5) / taps)) continue;
      a += c[3]; r += c[0] * c[3]; g += c[1] * c[3]; b += c[2] * c[3]; hits++;
    }
    if (a <= 0) continue;
    sample(px + 0.5, py + 0.5);
    const dx = px + 0.5 - x, dy = py + 0.5 - y, along = (dx * ax + dy * ay) / length, across = ((dx * rx + dy * ry) / length / stretch) * (flip ? -1 : 1);
    sprite.normal.at((across + 0.5) * SPRITE, (1 - along) * SPRITE - 3, n);
    if (hits) { nx = n[0] * (flip ? -1 : 1); ny = n[1]; }
    const alpha = Math.min(1, a / (taps * taps)), i = (py * canvas.width + px) * 4, keep = colour[i + 3] * (1 - alpha), total = keep + alpha;
    const t = tint ?? [1, 1, 1];
    colour[i] = (colour[i] * keep + (r / a) * shade * t[0] * alpha) / total;
    colour[i + 1] = (colour[i + 1] * keep + (g / a) * shade * t[1] * alpha) / total;
    colour[i + 2] = (colour[i + 2] * keep + (b / a) * shade * t[2] * alpha) / total;
    colour[i + 3] = total;
    let wx = nx * rx + ny * ax + tilt[0], wy = -(nx * ry + ny * ay) + tilt[1];
    const l = Math.hypot(wx, wy);
    if (l > 0.85) { wx *= 0.85 / l; wy *= 0.85 / l; }
    normal[i] = normal[i] * (1 - alpha) + (wx / 2 + 0.5) * alpha;
    normal[i + 1] = normal[i + 1] * (1 - alpha) + (wy / 2 + 0.5) * alpha;
    normal[i + 2] = normal[i + 2] * (1 - alpha) + (Math.sqrt(Math.max(0, 1 - wx * wx - wy * wy)) / 2 + 0.5) * alpha;
    const j = py * canvas.width + px, sx = Math.min(SPRITE - 1, Math.max(0, Math.floor((across + 0.5) * SPRITE))), sy = Math.min(SPRITE - 1, Math.max(0, Math.floor((1 - along) * SPRITE)));
    canvas.rough[j] = canvas.rough[j] * (1 - alpha) + (sprite.rough[sy * SPRITE + sx] || 0.6) * alpha;
  }
}

/** A tapering twig as a soft round line. */
export function twig(canvas: Canvas, points: [number, number][], from: number, to: number, colour: number[], clip = [0, 0, canvas.width, canvas.height]) {
  const { data } = canvas.colour, normal = canvas.normal.data;
  for (let k = 1; k < points.length; k++) {
    const [ax, ay] = points[k - 1], [bx, by] = points[k], ra = from + (to - from) * ((k - 1) / (points.length - 1)), rb = from + (to - from) * (k / (points.length - 1));
    const dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy || 1, l = Math.sqrt(l2), r = Math.max(ra, rb) + 1.5;
    for (let y = Math.max(clip[1], Math.floor(Math.min(ay, by) - r)); y < Math.min(clip[3], Math.max(ay, by) + r); y++) for (let x = Math.max(clip[0], Math.floor(Math.min(ax, bx) - r)); x < Math.min(clip[2], Math.max(ax, bx) + r); x++) {
      const t = Math.min(1, Math.max(0, ((x + 0.5 - ax) * dx + (y + 0.5 - ay) * dy) / l2)), radius = ra + (rb - ra) * t;
      const side = ((x + 0.5 - ax) * -dy + (y + 0.5 - ay) * dx) / l, d = Math.hypot(x + 0.5 - ax - dx * t, y + 0.5 - ay - dy * t);
      const alpha = Math.min(1, Math.max(0, radius - d + 0.5));
      if (alpha <= 0) continue;
      const i = (y * canvas.width + x) * 4, s = Math.max(-0.8, Math.min(0.8, side / Math.max(radius, 0.5))), shade = 1 - 0.35 * Math.abs(s);
      for (let c = 0; c < 3; c++) data[i + c] = data[i + c] * (1 - alpha) + colour[c] * shade * alpha;
      data[i + 3] = Math.max(data[i + 3], alpha);
      normal[i] = 0.5 + (s * -dy) / l / 2; normal[i + 1] = 0.5 - (s * dx) / l / 2; normal[i + 2] = 0.5 + Math.sqrt(1 - s * s) / 2;
    }
  }
}

/** Divide out the leaf's own colour, so that COLOR_0 can say which season it is. `level` is the brightness that remains. */
export function neutral(sprite: Sprite, level = 0.74, hue = 0.35): Sprite {
  const colour = sprite.colour.clone(), { mean } = sprite;
  const grey = mean[0] * 0.299 + mean[1] * 0.587 + mean[2] * 0.114;
  for (let i = 0; i < colour.data.length; i += 4) {
    const l = (colour.data[i] * 0.299 + colour.data[i + 1] * 0.587 + colour.data[i + 2] * 0.114) / grey;
    for (let k = 0; k < 3; k++) {
      const own = colour.data[i + k] / Math.max(mean[k], 0.05);
      colour.data[i + k] = Math.min(1, Math.max(0.03, (l * (1 - hue) + own * hue) * level));
    }
  }
  return { ...sprite, colour, mean: [level, level, level] };
}

/** A shoot with leaves on side twigs, kept inside an existing outline. `inside` answers in cell units, y down. */
export function shoot(canvas: Canvas, box: number[], leaves: Sprite[], rng: Random, options: { size: number; count: number; twigs: number; tint?: number[]; stem?: number[]; inside?: (x: number, y: number) => boolean; spread?: number }) {
  const [x0, y0, x1, y1] = box, w = x1 - x0, h = y1 - y0, { size, count, twigs, stem = [0.3, 0.26, 0.22], spread = 0.9 } = options;
  const spine: [number, number][] = [];
  let lean = rng.range(-0.06, 0.06);
  for (let k = 0; k <= 10; k++) { const t = k / 10; lean += rng.range(-0.02, 0.02); spine.push([x0 + w * (0.5 + lean * t), y1 - h * 0.86 * t - 2]); }
  const lines: { points: [number, number][]; order: number }[] = [{ points: spine, order: 0 }];
  for (let k = 0; k < twigs; k++) {
    const t = 0.12 + 0.8 * ((k + rng() * 0.6) / twigs), at = spine[Math.floor(t * 10)], side = k % 2 ? 1 : -1, angle = side * rng.range(0.65, 1.05) * (1.15 - t * 0.55), length = h * 0.46 * Math.sin(Math.PI * (0.2 + 0.72 * t)) * rng.range(0.75, 1.1);
    const points: [number, number][] = [];
    for (let n = 0; n <= 5; n++) { const s = n / 5; points.push([at[0] + Math.sin(angle * (1 - 0.25 * s)) * length * s, at[1] - Math.cos(angle * (1 - 0.25 * s)) * length * s]); }
    lines.push({ points, order: 1 });
  }
  for (const line of lines) twig(canvas, line.points, line.order ? w * 0.0045 : w * 0.009, w * 0.0025, stem, box);
  const total = lines.reduce((n, l) => n + (l.order ? 1 : 1.2), 0), strokes: { stroke: Stroke; leaf: Sprite; z: number }[] = [];
  for (const line of lines) {
    const own = Math.round((count * (line.order ? 1 : 1.2)) / total);
    for (let k = 0; k <= own; k++) {
      const t = line.order ? 0.12 + 0.88 * (k / own) : 0.25 + 0.75 * (k / own), f = t * (line.points.length - 1), i = Math.min(line.points.length - 2, Math.floor(f)), [a, b] = [line.points[i], line.points[i + 1]];
      const x = a[0] + (b[0] - a[0]) * (f - i), y = a[1] + (b[1] - a[1]) * (f - i), forward = Math.atan2(b[0] - a[0], -(b[1] - a[1]));
      const last = k === own, angle = forward + (last ? rng.range(-0.2, 0.2) : (k % 2 ? 1 : -1) * spread * rng.range(0.6, 1.25)), length = w * size * rng.range(0.78, 1.12) * (last ? 1.05 : 1);
      const tip = [(x + Math.sin(angle) * length * 0.75 - x0) / w, (y - Math.cos(angle) * length * 0.75 - y0) / h];
      if (tip[0] < 0.02 || tip[0] > 0.98 || tip[1] < 0.02 || tip[1] > 0.99 || (options.inside && !options.inside(tip[0], tip[1]))) continue;
      strokes.push({ leaf: rng.pick(leaves), z: rng(), stroke: { x, y, angle, length, flip: rng() < 0.5, tilt: [rng.range(-0.38, 0.38), rng.range(-0.3, 0.38)], shadow: 0.42, tint: options.tint } });
    }
  }
  strokes.sort((a, b) => a.z - b.z);
  strokes.forEach((s, i) => { const depth = i / Math.max(1, strokes.length - 1); lay(canvas, s.leaf, { ...s.stroke, shade: 0.72 + 0.38 * depth + rng.range(-0.05, 0.05) }, box); });
}
/**
 * An open twig for the crown of a tree: a bent spine, a few long side shoots of unequal length, each with its own spray
 * of leaves, and sky between them. A card that is filled to a smooth oval reads as one giant leaf from any distance.
 */
export function spray(canvas: Canvas, box: number[], leaves: Sprite[], rng: Random, options: { size: number; tint?: number[]; stem?: number[]; shoots?: number; full?: number; /** Narrow leaves, such as needles. */ narrow?: number }) {
  const [x0, y0, x1, y1] = box, w = x1 - x0, h = y1 - y0, { size, stem = [0.3, 0.26, 0.22], shoots = 9, full = 1 } = options, pad = w * 0.015;
  type Line = { points: [number, number][]; order: number };
  const lines: Line[] = [], grow = (from: [number, number], angle: number, length: number, order: number) => {
    const points: [number, number][] = [from], bend = rng.range(-0.5, 0.5) - Math.sin(angle) * 0.35, steps = 7;
    let a = angle; for (let k = 1; k <= steps; k++) { a += bend / steps + rng.range(-0.07, 0.07); const [x, y] = points[k - 1], nx = x + (Math.sin(a) * length) / steps, ny = y - (Math.cos(a) * length) / steps, room = w * size * 0.45; points.push([Math.min(x1 - room, Math.max(x0 + room, nx)), Math.min(y1 - 2, Math.max(y0 + room, ny))]); }
    const line = { points, order }; lines.push(line); return line;
  };
  const spine = grow([x0 + w * 0.5, y1 - 2], rng.range(-0.1, 0.1), h * 0.8, 0), start = rng.int(0, 1);
  for (let k = 0; k < shoots; k++) {
    const t = 0.16 + (0.76 * (k + rng.range(0, 0.7))) / shoots, side = (k + start) % 2 ? 1 : -1, wide = Math.sin(Math.PI * (0.24 + 0.62 * t));
    const line = grow(spine.points[Math.min(7, Math.round(t * 7))], side * rng.range(0.7, 1.15) * (1.2 - t * 0.6), w * 0.5 * wide * rng.pick([0.62, 0.85, 1, 1.12]), 1);
    if (rng() < 0.7) { const [a, b] = [line.points[3], line.points[4]]; grow(a, Math.atan2(b[0] - a[0], -(b[1] - a[1])) + (rng() < 0.5 ? -1 : 1) * rng.range(0.5, 0.8), w * 0.24 * wide * rng.range(0.7, 1.1), 2); }
  }
  for (const { points, order } of lines) twig(canvas, points, w * [0.01, 0.006, 0.004][order], w * 0.0028, stem, box);
  const strokes: { stroke: Stroke; leaf: Sprite; z: number }[] = [];
  for (const { points, order } of lines) {
    const long = points.slice(1).reduce((n, p, k) => n + Math.hypot(p[0] - points[k][0], p[1] - points[k][1]), 0), own = Math.max(3, Math.round((long / (w * size)) * 2.5 * full)), first = [0.3, 0.2, 0.16][order];
    for (let k = 0; k <= own; k++) {
      const f = (first + (1 - first) * (k / own)) * (points.length - 1), i = Math.min(points.length - 2, Math.floor(f)), [a, b] = [points[i], points[i + 1]], x = a[0] + (b[0] - a[0]) * (f - i), y = a[1] + (b[1] - a[1]) * (f - i);
      const last = k === own, angle = Math.atan2(b[0] - a[0], -(b[1] - a[1])) + (last ? rng.range(-0.25, 0.25) : (k % 2 ? 1 : -1) * rng.range(0.55, 1.2)), length = w * size * rng.range(0.82, 1.2), tip = [x + Math.sin(angle) * length, y - Math.cos(angle) * length];
      if (tip[0] < x0 + pad || tip[0] > x1 - pad || tip[1] < y0 + pad || tip[1] > y1 - pad) continue;
      strokes.push({ leaf: rng.pick(leaves), z: rng(), stroke: { x, y, angle, length, flip: rng() < 0.5, tilt: [rng.range(-0.45, 0.45), rng.range(-0.35, 0.45)], shadow: 0.5, tint: options.tint } });
    }
  }
  strokes.sort((a, b) => a.z - b.z);
  strokes.forEach((s, i) => { const depth = i / Math.max(1, strokes.length - 1); lay(canvas, s.leaf, { ...s.stroke, stretch: options.narrow ?? 1, shade: 0.56 + 0.52 * depth + rng.range(-0.13, 0.13) }, box); });
  const lengths = strokes.map((s) => s.stroke.length / w).sort((a, b) => a - b);
  return { leaves: strokes.length, share: lengths[lengths.length >> 1] };
}
/** A finished picture as something that can be laid again: a twig on a bough. */
export function sprite(canvas: Canvas, box: number[]): Sprite {
  const [x0, y0, x1, y1] = box, out: Sprite = { colour: new Pixels(SPRITE, SPRITE), normal: new Pixels(SPRITE, SPRITE), rough: new Float32Array(SPRITE * SPRITE), mean: [0.7, 0.7, 0.7] }, k = (x1 - x0) / SPRITE, m = (y1 - y0) / SPRITE, taps = 2;
  for (let y = 0; y < SPRITE; y++) for (let x = 0; x < SPRITE; x++) {
    const c = [0, 0, 0, 0], n = [0, 0]; let r = 0;
    for (let ty = 0; ty < taps; ty++) for (let tx = 0; tx < taps; tx++) {
      const i = Math.min(y1 - 1, Math.floor(y0 + (y + (ty + 0.5) / taps) * m)) * canvas.width + Math.min(x1 - 1, Math.floor(x0 + (x + (tx + 0.5) / taps) * k)), a = canvas.colour.data[i * 4 + 3];
      for (let q = 0; q < 3; q++) c[q] += canvas.colour.data[i * 4 + q] * a;
      c[3] += a; n[0] += (canvas.normal.data[i * 4] * 2 - 1) * a; n[1] += (canvas.normal.data[i * 4 + 1] * 2 - 1) * a; r += canvas.rough[i] / taps ** 2;
    }
    const i = (y * SPRITE + x) * 4, a = Math.max(c[3], 1e-6);
    out.colour.data.set([c[0] / a, c[1] / a, c[2] / a, c[3] / taps ** 2], i); out.normal.data.set([n[0] / a, n[1] / a, 0, 1], i); out.rough[i / 4] = r;
  }
  return out;
}
/** A whole bough for the distance: one twig at the end and more on both sides, behind and before each other. */
export function bough(canvas: Canvas, box: number[], twigs: Sprite[], rng: Random, options: { scale: number; stem?: number[] }) {
  const [x0, y0, x1, y1] = box, w = x1 - x0, h = y1 - y0, { scale, stem = [0.3, 0.26, 0.22] } = options, spine: [number, number][] = [], lean = rng.range(-0.1, 0.1), length = w * scale;
  for (let k = 0; k <= 8; k++) { const t = k / 8; spine.push([x0 + w * (0.5 + lean * Math.sin(t * 2.4)), y1 - 2 - t * (h - length * 0.98)]); }
  twig(canvas, spine, w * 0.009, w * 0.003, stem, box);
  const places: { x: number; y: number; angle: number; z: number; length: number }[] = [{ x: spine[8][0], y: spine[8][1] + length * 0.05, angle: rng.range(-0.15, 0.15), z: 1, length }];
  for (let k = 0; k < 11; k++) {
    const t = 0.1 + (k / 11) * 0.88, side = k % 2 ? 1 : -1, [x, y] = spine[Math.min(8, Math.round(t * 8))], angle = side * rng.range(0.6, 1.2) * (1.25 - t * 0.6), out = rng.range(0, 0.3) * w * Math.sin(Math.PI * (0.25 + 0.6 * t)), at: [number, number] = [x + Math.sin(angle) * out, y - Math.cos(angle) * out];
    const reach = [at[0] + Math.sin(angle) * length, at[1] - Math.cos(angle) * length];
    if (reach[0] < x0 - length * 0.05 || reach[0] > x1 + length * 0.05 || reach[1] < y0 - length * 0.1) { at[0] = x; at[1] = y; }
    twig(canvas, [[x, y], at], w * 0.005, w * 0.003, stem, box);
    places.push({ x: at[0], y: at[1], angle, z: rng(), length: length * rng.range(0.85, 1.08) });
  }
  for (const t of [0.12, 0.3, 0.46, 0.62]) { const [x, y] = spine[Math.round(t * 8)]; places.push({ x, y, angle: rng.range(-0.5, 0.5), z: rng.range(0.3, 1), length }); }
  places.sort((a, b) => a.z - b.z);
  places.forEach((p, i) => lay(canvas, rng.pick(twigs), { x: p.x, y: p.y, angle: p.angle, length: p.length, flip: rng() < 0.5, shade: 0.62 + (0.42 * i) / places.length, shadow: 0.45, tilt: [Math.sin(p.angle) * 0.25, rng.range(-0.15, 0.25)] }, box));
}
export { random };
