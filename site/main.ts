import { showcase } from "@moritzbrantner/asset-kit-core/stage";
import { scenes } from "./scenes.ts";

await showcase({
  title: "Vegetation",
  tagline: "Plants that find their own way over stone, wood and ground.",
  repository: "https://github.com/moritzbrantner/vegetation-kit",
  theme: { accent: "#a9c65c", paper: "#151a14", ink: "#ecefe2" },
  scenes,
});
