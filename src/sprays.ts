// Which twig pictures the atlas `vegetation-sprays` holds, and how large the leaves on them are in life. The drawing in
// scripts/prepare.ts, the crowns in crown.ts and the tests share this table, so a leaf keeps its true size everywhere.
export type SprayName = "oak" | "beech" | "birch" | "alder" | "apple" | "plum" | "hazel" | "hawthorn" | "elder" | "bramble" | "holly" | "juniper";
export type SpraySpecies = {
  /** Length of a usual leaf in metres, and what field guides give as smallest and largest. */
  leaf: number; range: [number, number];
  /** Cells with one twig each, and one cell with a whole bough for the distance. */
  twigs: number[]; bough: number;
  /** Leaf length as a share of the picture's width. */
  share: number; boughShare: number;
  /** Colour in sunlight, and how different one twig may be from the next. */
  colour: string; vary?: number;
};
export const SHEET = { columns: 4, rows: 5, cell: 512, gutter: 8 };
export const SPRAYS: Record<SprayName, SpraySpecies> = {
  oak: { leaf: 0.1, range: [0.07, 0.14], twigs: [0, 1], bough: 14, share: 0.16, boughShare: 0.064, colour: "#5f7a2c" },
  beech: { leaf: 0.075, range: [0.05, 0.1], twigs: [2, 3], bough: 15, share: 0.145, boughShare: 0.058, colour: "#5c8230" },
  birch: { leaf: 0.052, range: [0.03, 0.07], twigs: [4], bough: 16, share: 0.13, boughShare: 0.052, colour: "#6d8a35" },
  alder: { leaf: 0.075, range: [0.04, 0.1], twigs: [5], bough: 15, share: 0.155, boughShare: 0.058, colour: "#4c6e2e" },
  apple: { leaf: 0.07, range: [0.05, 0.1], twigs: [6], bough: 15, share: 0.15, boughShare: 0.058, colour: "#668638" },
  plum: { leaf: 0.065, range: [0.04, 0.1], twigs: [7], bough: 17, share: 0.15, boughShare: 0.06, colour: "#587a34" },
  hazel: { leaf: 0.09, range: [0.06, 0.12], twigs: [8], bough: 15, share: 0.18, boughShare: 0.058, colour: "#6a8c36" },
  hawthorn: { leaf: 0.042, range: [0.02, 0.06], twigs: [9], bough: 14, share: 0.13, boughShare: 0.064, colour: "#527230" },
  elder: { leaf: 0.075, range: [0.05, 0.12], twigs: [10], bough: 17, share: 0.17, boughShare: 0.06, colour: "#58803a" },
  bramble: { leaf: 0.06, range: [0.04, 0.09], twigs: [11], bough: 16, share: 0.17, boughShare: 0.052, colour: "#4f7430" },
  holly: { leaf: 0.062, range: [0.04, 0.1], twigs: [12], bough: 18, share: 0.16, boughShare: 0.062, colour: "#2f5228" },
  juniper: { leaf: 0.013, range: [0.008, 0.02], twigs: [13], bough: 19, share: 0.045, boughShare: 0.03, colour: "#5d7a5c" },
};
/** Texture rectangle of a cell: left, top, right, bottom. */
export function cellOf(cell: number): [number, number, number, number] {
  const { columns, rows, cell: size, gutter } = SHEET, x = cell % columns, y = Math.floor(cell / columns), g = gutter / size;
  return [(x + g) / columns, (y + g) / rows, (x + 1 - g) / columns, (y + 1 - g) / rows];
}
/** Which species and which kind of picture a texture coordinate belongs to. */
export function cellAt(u: number, v: number) { return Math.floor(v * SHEET.rows) * SHEET.columns + Math.floor(u * SHEET.columns); }
/** Mean of every cell in screen values. The drawing brings each cell to it, so that vertex colours alone say how green a leaf is. */
export const SPRAY_MEAN = 0.6;
