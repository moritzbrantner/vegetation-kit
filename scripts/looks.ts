// Turn a photographed texture into a painted or a drawn one. The layout stays, so every mesh keeps its UVs.
import { blur, Pixels } from "./pixels.ts";

const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const smooth = (a: number, b: number, v: number) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };
/** Repeatable value noise that tiles over `period` cells. */
export function noise(x: number, y: number, seed: number, period = 0) {
  const hash = (a: number, b: number) => { if (period) { a = ((a % period) + period) % period; b = ((b % period) + period) % period; } let h = Math.imul(a, 374761393) ^ Math.imul(b, 668265263) ^ Math.imul(seed, 1274126177); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
  const ix = Math.floor(x), iy = Math.floor(y), fx = x - ix, fy = y - iy, u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy);
  return (hash(ix, iy) * (1 - u) + hash(ix + 1, iy) * u) * (1 - v) + (hash(ix, iy + 1) * (1 - u) + hash(ix + 1, iy + 1) * u) * v;
}

/** Kuwahara: each pixel takes the mean of the calmest of the eight sectors round it. Edges stay, detail becomes strokes. */
function kuwahara(image: Pixels, radius: number) {
  const { width: w, height: h, data } = image, out = image.clone(), sum = Array.from({ length: 5 }, () => new Float64Array((w + 1) * (h + 1)));
  const at = (x: number, y: number) => y * (w + 1) + x;
  for (let y = 0; y < h; y++) {
    const row = [0, 0, 0, 0, 0];
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4, a = data[i + 3] > 0.3 ? 1 : 0, l = data[i] * 0.3 + data[i + 1] * 0.59 + data[i + 2] * 0.11;
      const v = [data[i] * a, data[i + 1] * a, data[i + 2] * a, l * l * a, a];
      for (let k = 0; k < 5; k++) { row[k] += v[k]; sum[k][at(x + 1, y + 1)] = sum[k][at(x + 1, y)] + row[k]; }
    }
  }
  const boxes = [[-1, -1, 0, 0], [0, -1, 1, 0], [-1, 0, 0, 1], [0, 0, 1, 1], [-0.5, -1.2, 0.5, 0], [-0.5, 0, 0.5, 1.2], [-1.2, -0.5, 0, 0.5], [0, -0.5, 1.2, 0.5]];
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = (y * w + x) * 4;
    let best = Infinity;
    for (const [bx0, by0, bx1, by1] of boxes) {
      const x0 = clamp(Math.round(x + bx0 * radius), 0, w), x1 = clamp(Math.round(x + bx1 * radius) + 1, 0, w), y0 = clamp(Math.round(y + by0 * radius), 0, h), y1 = clamp(Math.round(y + by1 * radius) + 1, 0, h);
      const v = sum.map((s) => s[at(x1, y1)] - s[at(x0, y1)] - s[at(x1, y0)] + s[at(x0, y0)]), n = v[4];
      if (n < 3) continue;
      const l = (v[0] * 0.3 + v[1] * 0.59 + v[2] * 0.11) / n, variance = v[3] / n - l * l;
      if (variance < best) { best = variance; out.data[i] = v[0] / n; out.data[i + 1] = v[1] / n; out.data[i + 2] = v[2] / n; }
    }
  }
  return out;
}

/** Gouache: flattened strokes, a little more colour, bristle marks and a softened, wandering outline. */
export function painterly(image: Pixels, options: { radius: number; cutout: boolean; seed: number; tile?: boolean }) {
  const { radius, cutout, seed } = options, out = kuwahara(kuwahara(image, radius), Math.max(2, radius * 0.6)), { width: w, height: h } = image;
  const alpha = cutout ? blur(image.channel(3), w, h, radius * 0.55) : undefined;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = (y * w + x) * 4, p = options.tile ? w / 6 : 0;
    const bristle = noise(x / 6 + noise(x / 40, y / 40, seed) * 3, y / 34, seed + 3, options.tile ? 0 : 0) - 0.5, patch = noise(x / 22, y / 22, seed + 9, p ? Math.round(w / 22) : 0) - 0.5;
    const l = out.data[i] * 0.3 + out.data[i + 1] * 0.59 + out.data[i + 2] * 0.11, value = 1 + bristle * 0.16 + patch * 0.12;
    for (let k = 0; k < 3; k++) out.data[i + k] = clamp((l + (out.data[i + k] - l) * 1.28) * value + (k === 0 ? 0.012 : k === 2 ? -0.008 : 0));
    if (alpha) out.data[i + 3] = smooth(0.3, 0.52, alpha[y * w + x] + (noise(x / 9, y / 9, seed + 5) - 0.5) * 0.24);
  }
  return out;
}

/** Pen and wash: the scan's own veins, cracks and outline become lines over pale paper. */
export function ink(image: Pixels, options: { scale: number; cutout: boolean; seed: number; hatch?: number; tile?: boolean; colour?: number; /** Width of the contour, for shapes seen from afar. */ pen?: number }) {
  const { scale, cutout, seed, hatch = 1, colour = 0.55, pen = 1.5 } = options, { width: w, height: h, data } = image, out = image.clone();
  const alpha = image.channel(3), light = image.luminance();
  if (cutout) { let sum = 0, n = 0; for (let i = 0; i < light.length; i++) if (alpha[i] > 0.5) { sum += light[i]; n++; } for (let i = 0; i < light.length; i++) light[i] = light[i] * alpha[i] + (sum / n) * (1 - alpha[i]); }
  const fine = blur(light, w, h, 0.9 * scale, options.tile), wide = blur(light, w, h, 2.6 * scale, options.tile), broad = blur(light, w, h, 11 * scale, options.tile), body = blur(image.channel(0), w, h, 6 * scale, options.tile), bodyG = blur(image.channel(1), w, h, 6 * scale, options.tile), bodyB = blur(image.channel(2), w, h, 6 * scale, options.tile);
  const inner = cutout ? blur(alpha, w, h, pen * scale) : undefined;
  let mean = 0, count = 0;
  for (let i = 0; i < broad.length; i++) if (alpha[i] > 0.5) { mean += broad[i]; count++; }
  mean /= count;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const j = y * w + x, i = j * 4, wobble = (noise(x / 14, y / 14, seed) - 0.5) * 0.02;
    // Light veins and dark cracks both become a pen line.
    const ridge = Math.abs(fine[j] - wide[j]) / Math.max(broad[j], 0.08), line = smooth(0.055, 0.12, ridge * (pen > 2 ? 1.35 : 1) + wobble) * 0.85;
    const outline = inner ? 1 - smooth(0.62, 0.8, inner[j] + wobble * 4) : 0;
    const tone = broad[j] / mean, stripe = Math.abs(((x + y * 0.9 + noise(x / 30, y / 30, seed + 1) * 10) / (5.2 * scale)) % 1 - 0.5) * 2;
    const shade = hatch * smooth(0.98, 0.74, tone) * smooth(0.52, 0.78, stripe) * 0.6;
    const dark = clamp(Math.max(line, outline, shade));
    const wash = 0.97 - 0.13 * smooth(1.0, 0.82, tone) + (noise(x / 60, y / 60, seed + 2) - 0.5) * 0.05, l = Math.max(0.05, body[j] * 0.3 + bodyG[j] * 0.59 + bodyB[j] * 0.11);
    const own = [body[j] / l, bodyG[j] / l, bodyB[j] / l];
    for (let k = 0; k < 3; k++) out.data[i + k] = clamp((wash * (1 - colour + colour * Math.min(1.35, own[k]))) * (1 - dark) + [0.13, 0.115, 0.1][k] * dark);
    out.data[i + 3] = cutout ? data[i + 3] : 1;
  }
  return out;
}
