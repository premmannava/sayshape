/// <reference types="vite/client" />
/**
 * Street map sample: the same spec in light and dark, over a Protomaps
 * basemap when a key is configured. The key comes from VITE_PROTOMAPS_KEY in
 * .env.local (never committed); without it the map draws its plain outlines.
 * Open http://localhost:5173/playground/street-map/index.html with npm run dev.
 */
import { coreComponents, darkTheme, lightTheme, SayShape, type Basemap } from "../../src/index";
import { mapComponents } from "../../src/components/map";
import { tileBasemap } from "../../src/components/map/tiles";
import { streetMapSpec } from "./spec";

const key = (import.meta.env.VITE_PROTOMAPS_KEY as string | undefined)?.trim() ?? "";
let basemap: Basemap | undefined;
if (key) {
  basemap = tileBasemap({
    url: `https://api.protomaps.com/tiles/v4/{z}/{x}/{y}.mvt?key=${encodeURIComponent(key)}`,
    maxzoom: 15,
    attribution: "© OpenStreetMap contributors · Protomaps",
  });
  document.querySelector("#note")!.textContent = "Street map sample over the Protomaps API. Scroll to zoom, drag to pan.";
} else {
  console.info("SayShape street map: no VITE_PROTOMAPS_KEY, so the map draws without streets. Add VITE_PROTOMAPS_KEY=<your key> to .env.local (see .env.example) and restart npm run dev.");
}

// One basemap for both: they share its tile cache.
for (const [id, theme] of [["light", lightTheme], ["dark", darkTheme]] as const) {
  const canvas = document.querySelector<HTMLCanvasElement>(`#${id}`)!;
  const ui = new SayShape(canvas, { components: [...coreComponents, ...mapComponents], theme, ...(basemap ? { basemap } : {}) });
  ui.setSpec(streetMapSpec);
  ui.expose(`sayshape_${id}`);
}
