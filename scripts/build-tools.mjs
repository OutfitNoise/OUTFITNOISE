// Packs the command-line tools of the image into single files without a node_modules directory.
import { build } from "esbuild";
await build({
  entryPoints: ["scripts/migrate.mjs", "scripts/reset-password.mjs"], outdir: "dist/scripts", outExtension: { ".js": ".mjs" }, bundle: true, platform: "node", target: "node24", format: "esm",
  external: ["pg-native"], banner: { js: 'import { createRequire } from "node:module"; const require = createRequire(import.meta.url);' },
});
