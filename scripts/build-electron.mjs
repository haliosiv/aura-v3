import { build } from "esbuild";

await Promise.all([
  build({
    entryPoints: ["electron/main.ts"],
    bundle: true,
    platform: "node",
    format: "cjs",
    target: "node20",
    external: ["electron"],
    outfile: "dist-electron/main.cjs",
  }),
  build({
    entryPoints: ["electron/preload.ts"],
    bundle: true,
    platform: "node",
    format: "cjs",
    target: "node20",
    external: ["electron"],
    outfile: "dist-electron/preload.cjs",
  }),
]);

console.log("Built Electron main and preload bundles.");
