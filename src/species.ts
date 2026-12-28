// How each climber behaves. Lengths are metres, weights compare the choices a growing tip has at every step.
import type { CellName } from "./atlas.ts";

export type SpeciesName = "ivy" | "creeper" | "wisteria" | "curtain" | "fig";
export type Leaf = { cell: CellName; cluster?: CellName; /** Blade length. */ size: [number, number]; /** Width over length. */ aspect: number; /** Leaves per metre of young stem. */ density: number; /** Metres a leaf stands off the surface. */ lift: [number, number]; /** 0 lies flat like a tile, 1 stands out. */ stand: number; /** How strongly the tip hangs down. */ droop: number; /** Bend along the blade. */ curl: number };
export type Species = {
  title: string; note: string;
  /** Rounds of growth at age 1, and metres per round. */
  rounds: number; step: number;
  /** Tip choices: keep going, climb, seek light, wander, avoid neighbours, follow ledges. */
  keep: number; climb: number; light: number; wander: number; avoid: number; ledge: number;
  /** Neighbours nearer than this count as a crowd, and more than `limit` of them stop a tip. */
  crowd: number; limit: number;
  /** Gap it can bridge, how far it hangs without support, and how readily it lets go at an edge (0 to 1). */
  reach: number; hang: number; trail: number;
  branch: { /** per metre */ chance: number; angle: [number, number]; orders: number; delay: [number, number] };
  stem: { tip: number; /** Growth with everything it feeds. */ gain: number; most: number; colour: [string, string]; bark: "bark" | "root" };
  leaf?: Leaf;
  /** Flowers at the ends of hanging or upper shoots. */
  bloom?: { cell: CellName; size: [number, number]; aspect: number; chance: number; colours: string[]; season: "spring" | "summer" };
  /** Young leaf, grown leaf, leaf in deep shade. */
  greens: [string, string, string];
  /** Evergreen, or the colours it turns before the leaves fall. */
  autumn?: string[];
};

export const SPECIES: Record<SpeciesName, Species> = {
  ivy: {
    title: "Ivy", note: "A dense evergreen mat. It branches wide, fills shade as readily as sun and drops short trails over edges.",
    rounds: 120, step: 0.042, keep: 0.9, climb: 0.8, light: 0.35, wander: 0.75, avoid: 1.05, ledge: 0.1, crowd: 0.13, limit: 1.7, reach: 0.22, hang: 0.55, trail: 0.25,
    branch: { chance: 3.7, angle: [0.5, 1.15], orders: 5, delay: [2, 16] },
    stem: { tip: 0.0016, gain: 0.0031, most: 0.045, colour: ["#6f6a4a", "#5d4a3a"], bark: "bark" },
    leaf: { cell: "ivy", cluster: "ivyCluster", size: [0.045, 0.115], aspect: 1, density: 42, lift: [0.012, 0.085], stand: 0.42, droop: 0.75, curl: 0.12 },
    greens: ["#80983f", "#3c5f27", "#263f20"],
  },
  creeper: {
    title: "Virginia creeper", note: "Fast fans of five-fingered leaves that hang like roof tiles. Scarlet in autumn, a bare net of stems in winter.",
    rounds: 104, step: 0.055, keep: 1.2, climb: 1.15, light: 0.6, wander: 0.42, avoid: 1.0, ledge: 0.1, crowd: 0.2, limit: 1.5, reach: 0.25, hang: 0.9, trail: 0.3,
    branch: { chance: 2.6, angle: [0.35, 0.8], orders: 4, delay: [1, 6] },
    stem: { tip: 0.0015, gain: 0.0026, most: 0.035, colour: ["#7d5a44", "#5a4435"], bark: "bark" },
    leaf: { cell: "creeper", cluster: "creeperCluster", size: [0.12, 0.2], aspect: 1, density: 17, lift: [0.03, 0.11], stand: 0.3, droop: 1, curl: 0.16 },
    greens: ["#8d9b40", "#4d722e", "#325427"], autumn: ["#8f2219", "#a83a20", "#74182a", "#b8602c", "#98302a"],
  },
  wisteria: {
    title: "Wisteria", note: "Few heavy, winding trunks. They climb first, then run along ledges and hang flower chains in spring.",
    rounds: 118, step: 0.06, keep: 1.7, climb: 1.25, light: 0.7, wander: 0.55, avoid: 0.9, ledge: 1.5, crowd: 0.3, limit: 1.2, reach: 0.45, hang: 0.75, trail: 0.45,
    branch: { chance: 1.7, angle: [0.4, 0.95], orders: 4, delay: [4, 22] },
    stem: { tip: 0.0026, gain: 0.0098, most: 0.11, colour: ["#7c7455", "#8a8071"], bark: "bark" },
    leaf: { cell: "pinnate", size: [0.19, 0.31], aspect: 0.5, density: 14, lift: [0.03, 0.14], stand: 0.65, droop: 0.95, curl: 0.3 },
    bloom: { cell: "raceme", size: [0.24, 0.42], aspect: 0.5, chance: 0.34, colours: ["#c9b2ec", "#b49ae0", "#d9c8f2", "#a98bd6"], season: "spring" },
    greens: ["#9aa850", "#5b8034", "#3d622b"], autumn: ["#d9b23a", "#c9992c", "#e2c452"],
  },
  curtain: {
    title: "Hanging vine", note: "Rooted high. It creeps to the nearest edge and falls in long curtains that sway.",
    rounds: 96, step: 0.05, keep: 1.1, climb: -0.75, light: 0.3, wander: 0.5, avoid: 0.9, ledge: 0.35, crowd: 0.1, limit: 2.2, reach: 0.12, hang: 2.6, trail: 0.95,
    branch: { chance: 2.6, angle: [0.3, 0.8], orders: 4, delay: [1, 9] },
    stem: { tip: 0.0014, gain: 0.0019, most: 0.02, colour: ["#7f8a45", "#66543f"], bark: "bark" },
    leaf: { cell: "heart", size: [0.05, 0.095], aspect: 0.92, density: 27, lift: [0.012, 0.05], stand: 0.5, droop: 0.9, curl: 0.18 },
    bloom: { cell: "flower", size: [0.05, 0.07], aspect: 1, chance: 0.05, colours: ["#ffffff", "#f3ecff"], season: "summer" },
    greens: ["#94a549", "#547a33", "#375a2a"], autumn: ["#c9b045", "#b48a34"],
  },
  fig: {
    title: "Strangler roots", note: "It starts on top and grows down. Pale roots flow over the stone, thicken, join and spread at the foot.",
    rounds: 104, step: 0.06, keep: 1.5, climb: -1.3, light: 0, wander: 0.75, avoid: 0.8, ledge: 0, crowd: 0.14, limit: 2, reach: 0.3, hang: 1.4, trail: 0.16,
    branch: { chance: 2.6, angle: [0.3, 1.1], orders: 4, delay: [0, 8] },
    stem: { tip: 0.0026, gain: 0.0088, most: 0.085, colour: ["#b39a7a", "#a49a88"], bark: "root" },
    leaf: { cell: "oval", cluster: "ovalCluster", size: [0.05, 0.09], aspect: 0.8, density: 3.2, lift: [0.02, 0.07], stand: 0.75, droop: 0.45, curl: 0.12 },
    greens: ["#93a34e", "#4c702f", "#335428"],
  },
};
