// A mixed community of the kit's own pieces, from dry slope to wet bank. Each row says where a species is at home.
import type { Member, Range } from "./planting.ts";

const any: Range = [-1, 0, 1, 2], flat: Range = [-1, 0, 16, 30], gentle: Range = [-1, 0, 24, 42], steep: Range = [-1, 0, 38, 58];
type Row = Omit<Member, "keys"> & { from: RegExp };
const rows: Row[] = [
  { title: "Oak", from: /tree\.oak(-\d)?$/, layer: "tree", radius: 3.4, density: 0.5, scale: [0.62, 0.85], slope: flat, light: [0.2, 0.5, 2, 3], moisture: [0.1, 0.25, 0.55, 0.7], shade: 1.7, lean: 0 },
  { title: "Beech", from: /tree\.beech-young/, layer: "tree", radius: 2.2, density: 0.5, scale: [0.8, 1.05], slope: gentle, light: any, moisture: [0.2, 0.3, 0.5, 0.65], shade: 1.7, lean: 0 },
  { title: "Birch", from: /tree\.birch/, layer: "tree", radius: 2, density: 0.8, scale: [0.6, 0.85], slope: gentle, light: [0.3, 0.6, 2, 3], moisture: [0.05, 0.12, 0.4, 0.55], patch: 9, shade: 1.3, lean: 0 },
  { title: "Alder", from: /tree\.alder/, layer: "tree", radius: 2, density: 1.6, scale: [0.55, 0.8], slope: gentle, light: any, moisture: [0.55, 0.68, 0.9, 1.05], shade: 1.4, lean: 0.05 },
  { title: "Hazel", from: /bush\.hazel/, layer: "shrub", radius: 1.1, density: 1.6, scale: [0.8, 1.15], slope: gentle, light: [0.1, 0.3, 0.8, 1.2], moisture: [0.2, 0.3, 0.6, 0.75], near: { tree: 0.9 } },
  { title: "Hawthorn", from: /bush\.hawthorn/, layer: "shrub", radius: 1.2, density: 0.7, scale: [0.55, 1.15], slope: steep, light: [0.35, 0.6, 2, 3], moisture: [0.02, 0.1, 0.4, 0.55] },
  { title: "Holly", from: /bush\.holly/, layer: "shrub", radius: 0.9, density: 1.2, scale: [0.6, 1], slope: gentle, light: [-1, 0, 0.55, 0.75], moisture: [0.15, 0.25, 0.6, 0.75], near: { tree: 1.1 } },
  { title: "Juniper", from: /bush\.juniper/, layer: "shrub", radius: 0.7, density: 1.2, scale: [0.6, 1.05], slope: steep, light: [0.5, 0.75, 2, 3], moisture: [-1, 0, 0.26, 0.38] },
  { title: "Bramble", from: /bush\.bramble/, layer: "shrub", radius: 0.8, density: 2.2, scale: [0.6, 1], slope: steep, light: [0.2, 0.4, 0.9, 1.3], moisture: [0.15, 0.3, 0.6, 0.75], patch: 6 },
  { title: "Reeds", from: /marsh-plants\.kit\.(cattails|reeds-edge|reeds-stand)/, layer: "herb", radius: 0.75, density: 26, scale: [0.6, 0.85], slope: gentle, light: [0.2, 0.45, 2, 3], moisture: [0.72, 0.8, 1, 1.1], patch: 4 },
  { title: "Sedge and rush", from: /marsh-plants\.kit\.(sedge|rushes|marsh-marigold)/, layer: "herb", radius: 0.45, density: 26, scale: [0.6, 0.95], slope: gentle, light: any, moisture: [0.6, 0.7, 0.95, 1.1] },
  { title: "Ferns", from: /^scan\.fern-/, layer: "herb", radius: 0.32, density: 60, scale: [0.9, 1.5], slope: steep, light: [-1, 0, 0.5, 0.72], moisture: [0.3, 0.4, 0.75, 0.9], near: { tree: 0.9, shrub: 0.7 } },
  { title: "Nettles", from: /^scan\.nettle-/, layer: "herb", radius: 0.3, density: 26, scale: [0.7, 1.15], slope: gentle, light: [0.15, 0.35, 0.8, 1.1], moisture: [0.4, 0.5, 0.75, 0.88], patch: 4 },
  { title: "Bluebells", from: /forest-floor\.kit\.(bluebells|wood-anemone)/, layer: "herb", radius: 0.5, density: 16, scale: [0.65, 0.95], slope: gentle, light: [-1, 0, 0.45, 0.65], moisture: [0.25, 0.35, 0.65, 0.8], near: { tree: 1.1 }, patch: 5, lean: 1 },
  { title: "Meadow flowers", from: /meadow\.kit\.flowers/, layer: "herb", radius: 0.55, density: 34, scale: [0.6, 0.95], slope: gentle, light: [0.55, 0.72, 2, 3], moisture: [0.12, 0.22, 0.5, 0.62], patch: 6, lean: 0.8 },
  { title: "Dandelions and dock", from: /^scan\.(dandelion|dock|celandine|sorrel|periwinkle)-/, layer: "herb", radius: 0.16, density: 70, scale: [0.9, 1.4], slope: gentle, light: [0.3, 0.5, 2, 3], moisture: [0.2, 0.3, 0.62, 0.8], patch: 3, lean: 0.7 },
  { title: "Tall grass", from: /^scan\.wild-grass-/, layer: "cover", radius: 0.4, density: 90, scale: [1.7, 2.6], slope: steep, light: [0.4, 0.6, 2, 3], moisture: [-1, 0, 0.5, 0.66], lean: 0.8 },
  { title: "Grass", from: /^scan\.(wild-grass|grass)-/, layer: "cover", radius: 0.17, density: 420, scale: [0.9, 1.5], slope: steep, light: [0.15, 0.35, 2, 3], moisture: [0.05, 0.15, 0.75, 0.9], lean: 0.7 },
];
/** Pieces that wear another style or season than the rest, such as `tree.birch.storybook-autumn`. */
const dressed = /\.(natural|storybook|painterly|ink)-(spring|summer|autumn|winter)$/;
/** The community out of whatever pieces are at hand. The planter dresses plain pieces itself, so those already dressed stay out. */
export function community(keys: string[], only?: (row: Row) => boolean): Member[] {
  return rows.filter((row) => !only || only(row)).flatMap(({ from, ...row }) => { const found = keys.filter((k) => from.test(k) && !dressed.test(k)); return found.length ? [{ ...row, keys: found }] : []; });
}
