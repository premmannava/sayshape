/**
 * Street map sample: the same spec in light and dark, over a Protomaps
 * basemap when a key is configured. The key comes from SAYSHAPE_PROTOMAPS_KEY in
 * .env.local (never committed); without it the map draws its plain outlines.
 * Open http://localhost:5173/playground/street-map/index.html with npm run dev.
 */
import { coreComponents, darkTheme, lightTheme, SayShape } from "../../src/index";
import { mapComponents } from "../../src/components/map";
import { protomapsBasemap } from "../basemap";
import { streetMapSpec } from "./spec";

const basemap = protomapsBasemap();
if (basemap) document.querySelector("#note")!.textContent = "Street map sample over the Protomaps API. Scroll to zoom, drag to pan.";

// One basemap for both: they share its tile cache.
for (const [id, theme] of [["light", lightTheme], ["dark", darkTheme]] as const) {
  const canvas = document.querySelector<HTMLCanvasElement>(`#${id}`)!;
  const ui = new SayShape(canvas, { components: [...coreComponents, ...mapComponents], theme, ...(basemap ? { basemap } : {}) });
  ui.setSpec(streetMapSpec);
  ui.expose(`sayshape_${id}`);
}
