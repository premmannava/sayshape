import { defineConfig } from "vitest/config";
import { loadEnv } from "vite";
import { resolve } from "node:path";
import { readModelEnv } from "./scripts/model-env";

// `npm run dev` serves the playground; `npm run build` builds the library.
export default defineConfig(({ mode, command }) => {
  const model = readModelEnv(mode, __dirname);
  // The playground's street tiles: the key stays here, like the model's, and the browser asks /api/tiles.
  // Only while serving: a static build has no proxy to answer.
  const protomapsKey = command === "serve" ? (loadEnv(mode, __dirname, "SAYSHAPE_").SAYSHAPE_PROTOMAPS_KEY ?? "").trim() : "";
  return {
    root: ".",
    server: {
      open: "/playground/index.html",
      // The playground's "Ask a model" goes through here, so the browser needs no
      // CORS from the model server and never sees the API key.
      proxy: {
        "/api/model": {
          target: model.url,
          changeOrigin: true,
          rewrite: (path: string) => path.replace(/^\/api\/model/, ""),
          headers: (model.apiKey ? { Authorization: `Bearer ${model.apiKey}` } : {}) as Record<string, string>,
        },
        ...(protomapsKey
          ? {
              "/api/tiles": {
                target: "https://api.protomaps.com/tiles/v4",
                changeOrigin: true,
                rewrite: (path: string) => `${path.replace(/^\/api\/tiles/, "").replace(/\?.*$/, "")}?key=${encodeURIComponent(protomapsKey)}`,
              },
            }
          : {}),
      },
    },
    // Not secret: which model to preselect and what to add to requests.
    define: {
      __SAYSHAPE_MODEL__: JSON.stringify(model.model),
      __SAYSHAPE_MODEL_URL__: JSON.stringify(model.url),
      __SAYSHAPE_USER_SUFFIX__: JSON.stringify(model.userSuffix),
      // Whether /api/tiles answers, never the key.
      __SAYSHAPE_STREETS__: JSON.stringify(Boolean(protomapsKey)),
    },
    build: {
      lib: {
        entry: {
          sayshape: resolve(__dirname, "src/index.ts"),
          map: resolve(__dirname, "src/components/map/index.ts"),
          // Opt-in street basemap for the map (vector tiles): hosts that don't import it carry none of it.
          "map-tiles": resolve(__dirname, "src/components/map/tiles/index.ts"),
          // Experimental and opt-in: hosts that don't import it don't have scenes.
          scene: resolve(__dirname, "src/components/scene/index.ts"),
          // Experimental and opt-in too: deck and slide, a trial for slide decks.
          slides: resolve(__dirname, "src/components/slides/index.ts"),
          // Experimental and opt-in: hosts that don't import it don't have device frames.
          device: resolve(__dirname, "src/components/device/index.ts"),
          testing: resolve(__dirname, "src/testing/index.ts"),
          model: resolve(__dirname, "src/model/index.ts"),
          // Framework wrappers: each its own entry, with the framework left to the host
          // (an optional peer dependency), so the core bundle never contains framework code.
          react: resolve(__dirname, "src/react/index.tsx"),
          element: resolve(__dirname, "src/element/index.ts"),
          vue: resolve(__dirname, "src/vue/index.ts"),
          svelte: resolve(__dirname, "src/svelte/index.ts"),
        },
        formats: ["es"],
      },
      rollupOptions: {
        external: [/^react(-dom)?(\/.*)?$/, /^vue(\/.*)?$/, /^svelte(\/.*)?$/],
        // Rollup drops "use client" from modules it bundles; put it back on the React entry,
        // so Next.js treats sayshape/react as a client component.
        output: { banner: (chunk) => (chunk.isEntry && chunk.name === "react" ? `"use client";` : "") },
        onwarn(warning, warn) {
          if (warning.code === "MODULE_LEVEL_DIRECTIVE" && warning.message.includes("use client")) return;
          warn(warning);
        },
      },
      sourcemap: true,
    },
    test: {
      environment: "node",
      include: ["test/**/*.test.ts", "test/**/*.test.tsx"],
      benchmark: { include: ["bench/**/*.bench.ts"] },
    },
  };
});
