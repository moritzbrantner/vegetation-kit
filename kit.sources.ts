import type { Source } from "@moritzbrantner/asset-kit-core";

const own = "https://github.com/moritzbrantner/vegetation-kit/releases/download/sources-v1";
const asset = "https://github.com/moritzbrantner/asset-tooling/releases/download";
const license = "MIT AND CC0-1.0";
/** asset-tooling replaces these bundles in place, so this repository keeps the exact archive. The hash is that of the original. */
const kept = (name: string, sha256: string, textures: string, rest: Partial<Source> & { keep?: string[] } = {}): Source & { keep?: string[] } => ({
  name, url: `${own}/${name}.tar`, sha256, license, credit: `Moritz Brantner, asset-tooling release ${name} of 2026${textures ? `, with ${textures}` : ""}`, ...rest,
});
const some = (prefix: string, names: string) => names.split(" ").map((n) => `${prefix}.kit.${n}`);

/** `keep` names the pieces this kit passes on, with light levels of its own. */
export const sources: (Source & { keep?: string[] })[] = [
  // Texture sets and scanned herbs made by scripts/prepare.ts.
  { name: "scans", url: "https://github.com/moritzbrantner/vegetation-kit/releases/download/sources-v2/scans.tar", sha256: "b6ceaa3e9b69c34a7290f0c2c1ab286b2a0358273bbf272c461c2eb64ef7e287", license: "CC0-1.0", credit: "Moritz Brantner, from ambientCG and Poly Haven scans (CC0)" },
  kept("greyhaven-trees", "894cb77711a80f2177f48f960d2928a39064840e684045fa83287697ba9740fd", "bark by Quaternius (CC0)", { family: "Bare trees", keep: some("greyhaven-trees", "dead-oak-2 dead-oak-3") }),
  kept("greyhaven-old-growth", "657a79ce2411fb474debff2a51301c3f22a059c0e687c05144f76b74e584a99d", "bark by Quaternius and scans by Poly Haven (CC0)", { family: { roots: "Roots and wood", branches: "Roots and wood", fern: "Ferns", "": "Mossy stones" }, keep: some("greyhaven-old-growth", "boulder-mossy branches-mossy fern-hartstongue fern-hartstongue-small fern-polypody pebbles roots-over-stone roots-sprawl roots-trunk-ring stones-mossy") }),
  kept("greyhaven-pines", "18023c8f334d61a61811f3db6945f950c7639eec61bb67c11cc667706c0e2ff6", "bark by Quaternius and twigs by Poly Haven (CC0)", { family: "Conifers", keep: some("greyhaven-pines", "needle-litter pine-sapling scots-pine spruce spruce-young") }),
  kept("village-garden", "e0389cdf1408c5f4b51a703d527b068999a8bdb8eadd83076541709a5589d1d4", "bark by Quaternius and scans by Poly Haven (CC0)", { family: "Hosts", keep: some("village-garden", "yard.barrel yard.handcart yard.water-butt yard.woodpile") }),
  kept("greyhaven-meadow", "9b04944e414024dc85de59c05abaf88408bd169512ab51de1e098d8eb5e98629", "grass and flowers by Quaternius (CC0)", { family: "Meadow", keep: some("greyhaven-meadow", "flowers-mixed flowers-red flowers-white flowers-yellow grass-clump grass-dry grass-short grass-tall") }),
  kept("greyhaven-marsh-plants", "34dc298a161e43c9b80442e482023bf0a076da537cd6dae1a0a4ca58a8d063c0", "grass and flowers by Quaternius (CC0)", { family: "Marsh", keep: some("greyhaven-marsh-plants", "cattails marsh-marigold reeds-edge reeds-stand rushes sedge-tussock water-lilies") }),
  kept("greyhaven-forest-floor", "0ef55b832bcdc7de386c302d688e6aed5f3a1b9b9276095aad53a986f3bc9775", "leaves by Quaternius (CC0)", { family: "Forest floor", keep: some("greyhaven-forest-floor", "bluebells bracken fern fern-large leaf-litter mushrooms wood-anemone") }),
  kept("greyhaven-deadwood", "7c6ee3b59035a19c0706b661e8eb559f0b8ac4ba3f1b7574b59a8af665f4b756", "bark by Quaternius and scans by Poly Haven (CC0)", { family: "Roots and wood", keep: some("greyhaven-deadwood", "branch-pile branches-scatter log-hollow log-oak log-pine root-plate stump-oak stump-pine") }),
  // Stone that plants climb. Only the pieces the scenes use are published here.
  { name: "shrine", url: `${asset}/shrine-kit-v1/shrine.kit.tar`, sha256: "dc1d8543bc89b24799b1fc1e21a68bf71476fafa7619a2aca9021b61c9953868", license, credit: "Moritz Brantner, asset-tooling release shrine-kit-v1", family: "Hosts", keep: some("shrine", "arch wall pillar pillar-broken fallen-blocks altar") },
  { name: "monuments", url: `${asset}/monuments-v1/monuments.kit.tar`, sha256: "78b293725d2dbf375833add3b8017e71ca2ceadc1fba4d48ea735b201b2f5e8f", license, credit: "Moritz Brantner, asset-tooling release monuments-v1, with scans by Poly Haven (CC0)", family: "Hosts", keep: some("monuments", "statue broken-column urn") },
  { name: "marshal-house", url: `${asset}/greyhaven-marshal-house-v1/greyhaven.marshal-house.tar`, sha256: "f178949b49f37553e7d96fb7b5fb7f032eea140097cf059849ec16685b63d603", license, credit: "Moritz Brantner, asset-tooling release greyhaven-marshal-house-v1", family: "Hosts", keep: ["shell", "roof", "door"].map((n) => `greyhaven.marshal-house.${n}`) },
  kept("limestone-rocks", "178294f9c820b36515a9e78b238acc3fc2541b583609819bfcec6518b2057765", "scans by Poly Haven (CC0)", { family: "Hosts", keep: some("limestone-rocks", "block-1 block-2 block-3 outcrop-1") }),
];
