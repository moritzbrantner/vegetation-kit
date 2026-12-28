// Where each leaf, flower and cluster sits in the kit's own leaf atlas. Every cell has its stalk at the bottom centre.
export const ATLAS = { size: 2048, columns: 8 };
export type CellName = "ivy" | "creeper" | "heart" | "pinnate" | "raceme" | "petal" | "flower" | "oval" | "blossom" | "maple" | "litter" | "ivyCluster" | "creeperCluster" | "ovalCluster";
const row = (y: number, from: number, count: number, step = 1) => Array.from({ length: count }, (_, i) => [from + i * step, y] as [number, number]);
export const CELLS: Record<CellName, { width: number; height: number; at: [number, number][] }> = {
  ivy: { width: 1, height: 1, at: row(0, 0, 8) },
  creeper: { width: 1, height: 1, at: row(1, 0, 4) },
  heart: { width: 1, height: 1, at: row(1, 4, 4) },
  pinnate: { width: 1, height: 2, at: row(2, 0, 4) },
  raceme: { width: 1, height: 2, at: row(2, 4, 2) },
  petal: { width: 1, height: 1, at: row(2, 6, 2) },
  flower: { width: 1, height: 1, at: row(3, 6, 2) },
  oval: { width: 1, height: 1, at: row(4, 0, 4) },
  blossom: { width: 1, height: 1, at: row(4, 4, 4) },
  maple: { width: 1, height: 1, at: row(5, 0, 4) },
  litter: { width: 1, height: 1, at: row(5, 4, 4) },
  ivyCluster: { width: 2, height: 2, at: row(6, 0, 2, 2) },
  creeperCluster: { width: 2, height: 2, at: row(6, 4, 1) },
  ovalCluster: { width: 2, height: 2, at: row(6, 6, 1) },
};
/** Left, stalk end, right and tip of one cell as texture coordinates. */
export function cell(name: CellName, index: number) {
  const { width, height, at } = CELLS[name], [x, y] = at[((index % at.length) + at.length) % at.length], n = ATLAS.columns, inset = 0.004;
  return { u0: (x + inset * n / 2) / n, u1: (x + width - inset * n / 2) / n, v0: (y + height - inset * n / 2) / n, v1: (y + inset * n / 2) / n };
}
