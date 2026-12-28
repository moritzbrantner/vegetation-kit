// Every download of the texture workshop, by URL and hash. Run `bun scripts/prepare.ts --pin` after adding one.
import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";

const root = join(import.meta.dir, "..");
const file = join(import.meta.dir, "pins.json");
const pins = await Bun.file(file).json().catch(() => ({})) as Record<string, string>;
const pinning = Bun.argv.includes("--pin");

export async function fetchPinned(url: string): Promise<string> {
  const path = join(root, ".work/downloads", new URL(url).host, url.replace(/^https?:\/\/[^/]+\//, "").replace(/[?=&]/g, "_"));
  let bytes: Buffer;
  if (existsSync(path)) bytes = await readFile(path);
  else {
    const response = await fetch(url, { signal: AbortSignal.timeout(300_000) });
    if (!response.ok) throw new Error(`${response.status} for ${url}`);
    bytes = Buffer.from(await response.arrayBuffer());
    await mkdir(dirname(path), { recursive: true });
    await writeFile(path, bytes);
  }
  const hash = createHash("sha256").update(bytes).digest("hex");
  if (pinning && !pins[url]) pins[url] = hash;
  if (pins[url] !== hash) throw new Error(`${url} has hash ${hash}, the pin says ${pins[url]}`);
  return path;
}
export async function savePins() {
  if (pinning) await writeFile(file, JSON.stringify(Object.fromEntries(Object.entries(pins).sort()), null, 1) + "\n");
}

/** One ambientCG material (CC0), unpacked. Returns the path of a map. */
export async function ambient(id: string) {
  const zip = await fetchPinned(`https://ambientcg.com/get?file=${id}_1K-JPG.zip`);
  const directory = join(root, ".work/unpacked", id);
  if (!existsSync(directory)) {
    await mkdir(directory, { recursive: true });
    const run = Bun.spawnSync(["unzip", "-qo", zip, "-d", directory]);
    if (run.exitCode) throw new Error(`${id}: ${run.stderr}`);
  }
  return (map: "Color" | "NormalGL" | "Roughness" | "Opacity" | "AmbientOcclusion" | "Displacement") => join(directory, `${id}_1K-JPG_${map}.jpg`);
}

/** One Poly Haven model (CC0) with its 1K maps and its cut-out mask. */
export async function haven(id: string) {
  const base = "https://dl.polyhaven.org/file/ph-assets/Models";
  const gltf = await fetchPinned(`${base}/gltf/1k/${id}/${id}_1k.gltf`);
  const bin = await fetchPinned(`${base}/gltf/8k/${id}/${id}.bin`).catch(() => fetchPinned(`${base}/gltf/4k/${id}/${id}.bin`));
  const jpg = (map: string) => fetchPinned(`${base}/jpg/1k/${id}/${id}_${map}_1k.jpg`);
  return { gltf, bin, jpg, alpha: () => fetchPinned(`${base}/png/1k/${id}/${id}_${id === "periwinkle_plant" ? "opacity" : "alpha"}_1k.png`) };
}
