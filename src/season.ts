// The year as numbers that every plant reads: grown climbers, shipped trees and scanned herbs alike.
export type Season = "spring" | "summer" | "autumn" | "winter";
export type SeasonRule = { /** Share of leaves on plants that drop them. */ leaves: number; /** Their size. */ size: number; /** Bright young green. */ fresh: number; /** Turned to autumn colours. */ turn: number; /** Tired evergreens. */ dull: number; bloom?: "spring" | "summer"; /** Leaves lying on the ground, per square metre. */ litter: number; snow: number };
export const SEASONS: Record<Season, SeasonRule> = {
  spring: { leaves: 0.8, size: 0.82, fresh: 1, turn: 0, dull: 0, bloom: "spring", litter: 0, snow: 0 },
  summer: { leaves: 1, size: 1, fresh: 0, turn: 0, dull: 0, bloom: "summer", litter: 0, snow: 0 },
  autumn: { leaves: 0.72, size: 0.97, fresh: 0, turn: 1, dull: 0.12, litter: 26, snow: 0 },
  winter: { leaves: 0.03, size: 0.85, fresh: 0, turn: 0.9, dull: 0.3, litter: 7, snow: 1 },
};
