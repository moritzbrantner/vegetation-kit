// The stones of the showcase. Data only: the page and the build load the pieces by key and grow on them.
import type { SpeciesName } from "./species.ts";

export type Placed = { key: string; at: [number, number, number]; turn?: number; tilt?: [number, number]; scale?: number };
export type Planted = { species: SpeciesName; near: [number, number, number]; radius: number; roots: number; from?: "foot" | "crown"; vigour?: number };

/** An arch with its broken walls, a guardian that lost its shrine, and what fell. */
export const RUIN: { stones: Placed[]; plants: Planted[] } = {
  stones: [
    { key: "shrine.kit.arch", at: [0, 0, 0] },
    { key: "shrine.kit.wall", at: [-3.85, 0, 0.1], turn: 0.05 },
    { key: "shrine.kit.wall", at: [3.7, -0.75, -0.25], turn: -0.12, tilt: [0.03, -0.035] },
    { key: "shrine.kit.pillar-broken", at: [-2.35, 0, 2.35], turn: 0.5 },
    { key: "shrine.kit.pillar", at: [2.3, 0, 2.15], turn: 0.2, tilt: [0.02, -0.03] },
    { key: "shrine.kit.fallen-blocks", at: [1.1, 0, 2.9], turn: 0.9 },
    { key: "shrine.kit.fallen-blocks", at: [-3.7, -0.05, 1.5], turn: 2.6, scale: 0.85 },
    { key: "monuments.kit.statue", at: [-0.05, 0, -3.1], turn: Math.PI, scale: 1.02 },
  ],
  plants: [
    { species: "ivy", near: [-1.7, 0, 0.35], radius: 0.8, roots: 2, vigour: 1.05 },
    { species: "ivy", near: [-4.6, 0, 0.4], radius: 1.2, roots: 2, vigour: 0.9 },
    { species: "wisteria", near: [1.75, 0, 0.35], radius: 0.8, roots: 1, vigour: 1.25 },
    { species: "curtain", near: [0.3, 3.9, 0.2], radius: 1.6, roots: 3, from: "crown", vigour: 0.9 },
    { species: "creeper", near: [4.3, 0, 0.2], radius: 1.4, roots: 2, vigour: 1 },
    { species: "ivy", near: [2.3, 0, 2.5], radius: 0.6, roots: 1, vigour: 0.7 },
  ],
};

/** A lived-in house: wisteria over the window, ivy on the shaded corner, creeper up the chimney, vines over the door. */
export const HOUSE: { stones: Placed[]; plants: (Planted & { id: string; title: string })[] } = {
  stones: [
    { key: "greyhaven.marshal-house.shell", at: [0, 0, 0] },
    { key: "greyhaven.marshal-house.roof", at: [0, 0, 0] },
    { key: "greyhaven.marshal-house.door", at: [-0.58, 0.01, 2.88] },
  ],
  plants: [
    { id: "wisteria", title: "Wisteria for the marshal house", species: "wisteria", near: [1.3, 0, 3.2], radius: 0.8, roots: 1, vigour: 1.75 },
    { id: "ivy", title: "Ivy for the marshal house", species: "ivy", near: [-4.1, 0, 2.6], radius: 1.2, roots: 2, vigour: 1.05 },
    { id: "creeper", title: "Virginia creeper for the marshal house", species: "creeper", near: [4.4, 0, 0.9], radius: 1.3, roots: 3, vigour: 1.15 },
  ],
};
