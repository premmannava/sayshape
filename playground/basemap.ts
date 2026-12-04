/**
 * The playgrounds' street basemap: Protomaps tiles through the dev server's
 * /api/tiles proxy when SAYSHAPE_PROTOMAPS_KEY is set in .env.local (restart
 * npm run dev after changing it). The key stays on the dev server, like
 * SAYSHAPE_API_KEY; without it, undefined, and maps draw their plain outlines.
 */
import type { Basemap } from "../src/index";
import { tileBasemap } from "../src/components/map/tiles";

declare const __SAYSHAPE_STREETS__: boolean;

export function protomapsBasemap(): Basemap | undefined {
  if (typeof __SAYSHAPE_STREETS__ === "undefined" || !__SAYSHAPE_STREETS__) {
    console.info("SayShape: no SAYSHAPE_PROTOMAPS_KEY, so maps draw without streets. Add SAYSHAPE_PROTOMAPS_KEY=<your key> to .env.local (see .env.example) and restart npm run dev.");
    return undefined;
  }
  return tileBasemap({
    url: "/api/tiles/{z}/{x}/{y}.mvt",
    maxzoom: 15,
    attribution: "© OpenStreetMap contributors · Protomaps",
  });
}
