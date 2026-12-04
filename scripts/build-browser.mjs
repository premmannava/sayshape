// Builds the engine as classic scripts for a plain <script src> (part of `npm run build`,
// after the ES modules, which empty dist/ first):
//
//   dist/sayshape.global.js       the global `sayshape`: SayShape, coreComponents,
//                                 sceneComponents, the themes, parse and Registry
//
// One file, no modules and no chunks, so a page can load them from a CDN:
// https://cdn.jsdelivr.net/npm/sayshape@<version>/dist/sayshape.global.js
// The MCP server's page for text-only chat apps does (mcp/src/fallback.ts).
import { build } from "vite";
import { fileURLToPath } from "node:url";

const at = (p) => fileURLToPath(new URL(`../${p}`, import.meta.url));

for (const [entry, name, file] of [
  ["src/browser.ts", "sayshape", "sayshape.global.js"],
]) {
  await build({
    configFile: false,
    logLevel: "warn",
    build: {
      outDir: at("dist"),
      emptyOutDir: false,
      // Recent browsers, the same ones the ES modules need.
      target: "es2020",
      sourcemap: false,
      lib: { entry: at(entry), name, formats: ["iife"], fileName: () => file },
    },
  });
}
