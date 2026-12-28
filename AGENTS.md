# vegetation-kit

- Systems live in `src/` and know nothing of the page. They are deterministic from a seed and return three.js objects.
- `src/climber.ts` grows round by round. Keep the rule that a younger plant is the start of the older one: every random choice of a shoot or a leaf comes from its own `random(...)` stream, never from a shared one.
- A step of growth is only accepted when it is clear of the host. Do not repair stems afterwards.
- `src/wind.ts` follows render-engine (`src/wind.rs`, `packages/three-lighting/src/wind.ts`). Change it there first. `displace` is the reference for the shader below it.
- A style must work in a file. No look may depend on a page shader. The only page shaders are wind and light through leaves.
- Colours: leaf textures are neutral and COLOR_0 carries target colour divided by `LEAF_LEVEL`. `dress` divides by the mean of the texture it finds in the `colours` tables.
- `scripts/prepare.ts` makes the `scans` source from pinned downloads. Layouts of shipped atlases never change, so meshes keep their UVs. After a change, upload the new tar under a new name to `sources-v1` or a new `sources-vN` release and move the hash in `kit.sources.ts`.
- Never change, move or delete a release in asset-tooling. Rolling bundles are kept as exact copies in this repository's `sources-v1`.
- Before a pull request: `bun run check`. Look at the pictures of `bunx asset-kit shots`, from more than one angle, not only at the exit code.
