import type { Source } from "@moritzbrantner/asset-kit-core";

const own = "https://github.com/moritzbrantner/vegetation-kit/releases/download/sources-v1";
const asset = "https://github.com/moritzbrantner/asset-tooling/releases/download";
const license = "MIT AND CC0-1.0";
/** asset-tooling replaces these bundles in place, so this repository keeps the exact archive. The hash is that of the original. */
const kept = (name: string, sha256: string, textures: string, rest: Partial<Source> = {}): Source => ({
  name, url: `${own}/${name}.tar`, sha256, license, credit: `Moritz Brantner, asset-tooling release ${name} of 2026${textures ? `, with ${textures}` : ""}`, ...rest,
});
const some = (prefix: string, names: string) => names.split(" ").map((n) => `${prefix}.kit.${n}`);

export const sources: Source[] = [
  // Texture sets and scanned herbs made by scripts/prepare.ts.
  { name: "scans", url: `${own}/scans.tar`, sha256: "7524b1f06c452df416d9187732b1abd57c6a13c3373c41bb08856da4b8686510", license: "CC0-1.0", credit: "Moritz Brantner, from ambientCG and Poly Haven scans (CC0)" },
  kept("greyhaven-trees", "894cb77711a80f2177f48f960d2928a39064840e684045fa83287697ba9740fd", "bark by Quaternius (CC0)", { family: { "dead-oak": "Bare trees", "": "Broadleaf trees" }, publish: "*" }),
  kept("greyhaven-old-growth", "657a79ce2411fb474debff2a51301c3f22a059c0e687c05144f76b74e584a99d", "bark by Quaternius and scans by Poly Haven (CC0)", { family: { ancient: "Ancient trees", roots: "Roots and wood", branches: "Roots and wood", fern: "Ferns", "": "Mossy stones" }, publish: "*" }),
  kept("greyhaven-pines", "18023c8f334d61a61811f3db6945f950c7639eec61bb67c11cc667706c0e2ff6", "bark by Quaternius and twigs by Poly Haven (CC0)", { family: "Conifers", publish: some("greyhaven-pines", "needle-litter pine-dead pine-sapling scots-pine scots-pine-windswept silver-fir-giant spruce spruce-young") }),
  kept("woodland-bushes", "e22bf8769f6b1d9f93b25fbfa2742955b298ec35dd8ea81b1f059d3a43d81749", "", { family: "Bushes", license: "MIT", publish: "*" }),
  kept("village-garden", "e0389cdf1408c5f4b51a703d527b068999a8bdb8eadd83076541709a5589d1d4", "bark by Quaternius and scans by Poly Haven (CC0)", { family: { crop: "Crops", yard: "Hosts", "wall-dry": "Hosts", "": "Fruit trees" }, publish: some("village-garden", "apple apple-2 pear pear-2 plum plum-2 apple-young pear-young plum-young crop.beans crop.cabbage crop.herbs crop.leek yard.barrel yard.handcart yard.water-butt yard.woodpile wall-dry.segment wall-dry.end") }),
  kept("greyhaven-meadow", "9b04944e414024dc85de59c05abaf88408bd169512ab51de1e098d8eb5e98629", "grass and flowers by Quaternius (CC0)", { family: "Meadow", publish: "*" }),
  kept("greyhaven-marsh-plants", "34dc298a161e43c9b80442e482023bf0a076da537cd6dae1a0a4ca58a8d063c0", "grass and flowers by Quaternius (CC0)", { family: "Marsh", publish: "*" }),
  kept("greyhaven-forest-floor", "0ef55b832bcdc7de386c302d688e6aed5f3a1b9b9276095aad53a986f3bc9775", "leaves by Quaternius (CC0)", { family: "Forest floor", publish: "*" }),
  kept("greyhaven-deadwood", "7c6ee3b59035a19c0706b661e8eb559f0b8ac4ba3f1b7574b59a8af665f4b756", "bark by Quaternius and scans by Poly Haven (CC0)", { family: "Roots and wood", publish: "*" }),
  kept("ivy", "3c0f75d9958d55b47c8a4bdba09d78ba829ea92b69abe2e8b4eda993b9827083", "", { family: "Placed ivy", license: "MIT", publish: "*" }),
  kept("moss", "42901220e66bcef72e1f53a26cfc8c68ec6df4ea634bb50c853f9042346e1881", "a moss scan by Poly Haven (CC0)", { family: "Placed moss", publish: "*" }),
  // Stone that plants climb. Only the pieces the scenes use are published here.
  { name: "shrine", url: `${asset}/shrine-kit-v1/shrine.kit.tar`, sha256: "dc1d8543bc89b24799b1fc1e21a68bf71476fafa7619a2aca9021b61c9953868", license, credit: "Moritz Brantner, asset-tooling release shrine-kit-v1", family: "Hosts", publish: some("shrine", "arch wall pillar pillar-broken fallen-blocks altar") },
  { name: "monuments", url: `${asset}/monuments-v1/monuments.kit.tar`, sha256: "78b293725d2dbf375833add3b8017e71ca2ceadc1fba4d48ea735b201b2f5e8f", license, credit: "Moritz Brantner, asset-tooling release monuments-v1, with scans by Poly Haven (CC0)", family: "Hosts", publish: some("monuments", "statue broken-column urn") },
  { name: "marshal-house", url: `${asset}/greyhaven-marshal-house-v1/greyhaven.marshal-house.tar`, sha256: "f178949b49f37553e7d96fb7b5fb7f032eea140097cf059849ec16685b63d603", license, credit: "Moritz Brantner, asset-tooling release greyhaven-marshal-house-v1", family: "Hosts", publish: ["shell", "roof", "door"].map((n) => `greyhaven.marshal-house.${n}`) },
  kept("limestone-rocks", "178294f9c820b36515a9e78b238acc3fc2541b583609819bfcec6518b2057765", "scans by Poly Haven (CC0)", { family: "Hosts", publish: some("limestone-rocks", "block-1 block-2 block-3 outcrop-1") }),
];
