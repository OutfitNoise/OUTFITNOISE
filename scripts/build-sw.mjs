// Bundles the service worker after "next build", when the names of the static files are known.
import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { build } from "esbuild";

const files = (dir) => readdirSync(dir, { recursive: true, withFileTypes: true }).filter((f) => f.isFile()).map((f) => join(f.parentPath, f.name).replaceAll("\\", "/"));
const revision = (file) => createHash("sha256").update(readFileSync(file)).digest("hex").slice(0, 16);
const manifest = [
  // ".p." marks the fonts that pages preload. The rest are alphabets this app never shows.
  ...files(".next/static").filter((f) => /\.(js|css)$|\.p\.[^/]*woff2$/.test(f)).map((f) => ({ url: f.replace(".next/", "/_next/"), revision: null })),
  ...["public/offline.html", "public/manifest.webmanifest", ...files("public/icons")].map((f) => ({ url: f.replace("public/", "/"), revision: revision(f) })),
];
await build({ entryPoints: ["sw/sw.ts"], outfile: "public/sw.js", bundle: true, minify: true, target: "es2022", define: { "self.__SW_MANIFEST": JSON.stringify(manifest), "process.env.NODE_ENV": '"production"' } });
console.log(`service worker with ${manifest.length} public files`);
