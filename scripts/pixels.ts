// Small image tools for the texture workshop: load, sample, compose, filter and encode.
import { mkdir, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import sharp from "sharp";

/** RGBA in 0..1 as stored (no colour conversion). */
export class Pixels {
  data: Float32Array;
  constructor(public width: number, public height: number, data?: Float32Array) { this.data = data ?? new Float32Array(width * height * 4); }
  static async load(path: string | Uint8Array, width?: number, height = width) {
    let image = sharp(path).ensureAlpha();
    if (width) image = image.resize(width, height, { fit: "fill", kernel: "lanczos3" });
    const { data, info } = await image.raw().toBuffer({ resolveWithObject: true });
    const out = new Pixels(info.width, info.height);
    for (let i = 0; i < data.length; i++) out.data[i] = data[i] / 255;
    return out;
  }
  fill(r: number, g: number, b: number, a: number) {
    for (let i = 0; i < this.data.length; i += 4) { this.data[i] = r; this.data[i + 1] = g; this.data[i + 2] = b; this.data[i + 3] = a; }
    return this;
  }
  clone() { return new Pixels(this.width, this.height, this.data.slice()); }
  /** Bilinear, clamped. `x` and `y` are pixels. */
  at(x: number, y: number, out: number[] = [0, 0, 0, 0]) {
    const { width: w, height: h, data } = this;
    x = Math.min(Math.max(x - 0.5, 0), w - 1.001);
    y = Math.min(Math.max(y - 0.5, 0), h - 1.001);
    const ix = Math.floor(x), iy = Math.floor(y), fx = x - ix, fy = y - iy, i = (iy * w + ix) * 4, j = i + w * 4;
    for (let k = 0; k < 4; k++) out[k] = (data[i + k] * (1 - fx) + data[i + 4 + k] * fx) * (1 - fy) + (data[j + k] * (1 - fx) + data[j + 4 + k] * fx) * fy;
    return out;
  }
  channel(k: number) {
    const out = new Float32Array(this.width * this.height);
    for (let i = 0; i < out.length; i++) out[i] = this.data[i * 4 + k];
    return out;
  }
  luminance() {
    const out = new Float32Array(this.width * this.height), d = this.data;
    for (let i = 0; i < out.length; i++) out[i] = d[i * 4] * 0.299 + d[i * 4 + 1] * 0.587 + d[i * 4 + 2] * 0.114;
    return out;
  }
  bytes() {
    const out = Buffer.alloc(this.data.length);
    for (let i = 0; i < out.length; i++) out[i] = Math.round(Math.min(Math.max(this.data[i], 0), 1) * 255);
    return out;
  }
  async save(path: string, alpha = true) {
    const image = sharp(this.bytes(), { raw: { width: this.width, height: this.height, channels: 4 } });
    await (alpha ? image : image.removeAlpha()).png({ compressionLevel: 6 }).toFile(path);
  }
}

/** Separable Gaussian. `wrap` keeps a tile seamless. */
export function blur(source: Float32Array, w: number, h: number, sigma: number, wrap = false) {
  const r = Math.max(1, Math.ceil(sigma * 2.6)), kernel = Array.from({ length: r * 2 + 1 }, (_, i) => Math.exp(-((i - r) ** 2) / (2 * sigma * sigma)));
  const sum = kernel.reduce((a, b) => a + b, 0);
  const pass = (from: Float32Array, dx: number, dy: number) => {
    const to = new Float32Array(from.length);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      let v = 0;
      for (let k = -r; k <= r; k++) {
        let px = x + dx * k, py = y + dy * k;
        if (wrap) { px = (px + w * 8) % w; py = (py + h * 8) % h; } else { px = Math.min(Math.max(px, 0), w - 1); py = Math.min(Math.max(py, 0), h - 1); }
        v += from[py * w + px] * kernel[k + r];
      }
      to[y * w + x] = v / sum;
    }
    return to;
  };
  return pass(pass(source, 1, 0), 0, 1);
}

/** Colour under transparent pixels, so that no fringe shows in the distance. */
export function bleed(image: Pixels, rounds = 10) {
  const { width: w, height: h, data } = image;
  let level = Uint8Array.from({ length: w * h }, (_, i) => (data[i * 4 + 3] > 0.35 ? 1 : 0));
  for (let n = 0; n < rounds; n++) {
    const next = level.slice();
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = y * w + x;
      if (level[i]) continue;
      let count = 0, r = 0, g = 0, b = 0;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const px = x + dx, py = y + dy;
        if (px < 0 || py < 0 || px >= w || py >= h) continue;
        const j = py * w + px;
        if (level[j]) { count++; r += data[j * 4]; g += data[j * 4 + 1]; b += data[j * 4 + 2]; }
      }
      if (count) { data[i * 4] = r / count; data[i * 4 + 1] = g / count; data[i * 4 + 2] = b / count; next[i] = 1; }
    }
    level = next;
  }
  let count = 0, r = 0, g = 0, b = 0;
  for (let i = 0; i < level.length; i++) if (level[i]) { count++; r += data[i * 4]; g += data[i * 4 + 1]; b += data[i * 4 + 2]; }
  for (let i = 0; i < level.length; i++) if (!level[i]) { data[i * 4] = r / count; data[i * 4 + 1] = g / count; data[i * 4 + 2] = b / count; }
  return image;
}

/** Halve an image. `ragged` keeps relief in alpha, which vertex alpha cuts later. Colour is weighted by alpha, and alpha is scaled so that a cut-out keeps its coverage. */
function mips(image: Pixels, kind: "colour" | "cutout" | "ragged" | "normal" | "data") {
  const covered = (p: Pixels, scale: number) => { let n = 0; for (let i = 3; i < p.data.length; i += 4) if (p.data[i] * scale >= 0.5) n++; return n / (p.data.length / 4); };
  const target = kind === "cutout" ? covered(image, 1) : 0;
  const levels = [image];
  let from = image;
  while (from.width > 1 || from.height > 1) {
    const w = Math.max(1, from.width >> 1), h = Math.max(1, from.height >> 1), to = new Pixels(w, h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const o = (y * w + x) * 4;
      let weight = 0, alpha = 0;
      const sum = [0, 0, 0];
      for (let dy = 0; dy < 2; dy++) for (let dx = 0; dx < 2; dx++) {
        const i = (Math.min(y * 2 + dy, from.height - 1) * from.width + Math.min(x * 2 + dx, from.width - 1)) * 4;
        const a = kind === "cutout" ? from.data[i + 3] + 0.004 : 1;
        for (let k = 0; k < 3; k++) sum[k] += from.data[i + k] * a;
        weight += a;
        alpha += from.data[i + 3];
      }
      for (let k = 0; k < 3; k++) to.data[o + k] = sum[k] / weight;
      to.data[o + 3] = alpha / 4;
      if (kind === "normal") {
        const [nx, ny, nz] = [to.data[o] * 2 - 1, to.data[o + 1] * 2 - 1, to.data[o + 2] * 2 - 1], l = Math.hypot(nx, ny, nz) || 1;
        to.data[o] = nx / l / 2 + 0.5; to.data[o + 1] = ny / l / 2 + 0.5; to.data[o + 2] = nz / l / 2 + 0.5;
      }
    }
    levels.push(to);
    from = to;
  }
  if (kind === "cutout") for (const level of levels.slice(1)) {
    let low = 0.5, high = 8;
    for (let n = 0; n < 14; n++) { const mid = (low + high) / 2; if (covered(level, mid) > target) high = mid; else low = mid; }
    for (let i = 3; i < level.data.length; i += 4) level.data[i] = Math.min(1, level.data[i] * high);
  }
  return levels;
}

/** Encode KTX2 with our own mip levels. Colour is small ETC1S, normals keep UASTC quality. */
let running = 0;
const waiting: (() => void)[] = [];
/** At most three encoders at once: the machine is shared. */
async function slot<T>(task: () => Promise<T>) {
  if (running >= 3) await new Promise<void>((go) => waiting.push(go));
  running++;
  try { return await task(); } finally { running--; waiting.shift()?.(); }
}
export const ktx = (...input: Parameters<typeof encodeKtx>) => slot(() => encodeKtx(...input));
async function encodeKtx(image: Pixels, path: string, kind: "colour" | "cutout" | "ragged" | "normal" | "data", quality = 190) {
  const work = `${path}.work`;
  await rm(work, { recursive: true, force: true });
  await mkdir(work, { recursive: true });
  const levels = mips(image, kind), files: string[] = [];
  for (const [i, level] of levels.entries()) {
    const file = join(work, `${String(i).padStart(2, "0")}.png`);
    await level.save(file, kind === "cutout" || kind === "ragged");
    files.push(file);
  }
  const srgb = kind === "colour" || kind === "cutout" || kind === "ragged";
  const format = kind === "cutout" || kind === "ragged" ? "R8G8B8A8_SRGB" : srgb ? "R8G8B8_SRGB" : "R8G8B8_UNORM";
  const encode = kind === "normal"
    ? ["--encode", "uastc", "--uastc-quality", "1", "--uastc-rdo", "--uastc-rdo-l", "2.2", "--zstd", "20"]
    : ["--encode", "basis-lz", "--clevel", "2", "--qlevel", String(quality)];
  const run = Bun.spawn(["ktx", "create", "--format", format, "--assign-tf", srgb ? "srgb" : "linear", "--levels", String(levels.length), ...encode, "--threads", "2", ...files, path], { stderr: "pipe" });
  if (await run.exited) throw new Error(`ktx: ${await new Response(run.stderr).text()}`);
  await rm(work, { recursive: true, force: true });
}

export async function writeJson(path: string, value: unknown) { await writeFile(path, JSON.stringify(value) + "\n"); }
