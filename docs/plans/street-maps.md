# Plan: street-level maps in SayShape

Status: MVP built (phase 1 and most of phase 2, ZXY only); see [section 9](#9-what-was-built-december-2026) for what was built, what changed from this plan and what's left.
Scope: the `map` component (`src/components/map/`), plus one engine option (`basemap`) and its types in the core (`src/basemap.ts`).

## 1. Problem

The `map` can't show streets. It draws bundled Natural Earth outlines (`world.json`, `states.json`, `water.json`, `places.json`), pre-projected in Web Mercator, and `viewport.ts` caps zoom at `MAX_ZOOM = 128` times the world-fit view. At that zoom one screen is still roughly 300 km across, so a "restaurants in Mangalagiri" answer shows state borders, one city dot and pins stacked on top of each other.

Goal: when the host app turns on a basemap, people can zoom from the world down to street level (about slippy-map zoom 16 to 17) and see water, parks, roads, buildings and place names, with the existing pins, clusters, legend, tooltips and accessibility mirror drawn on top.

Not in scope: routing, search or geocoding (that comes later, through host functions), 3D, rotation and tilt, satellite imagery, and offline downloads.

## 2. Constraints from the repo (do not break)

- **Rendering stays on the canvas** (`CLAUDE.md`, rule 7). No visible HTML, no Leaflet, no MapLibre DOM.
- **The core engine has no runtime dependencies.** Tile code must live in its own entry point so `sayshape` and the current `sayshape/map` bundles don't grow for people who don't use it.
- **Layout stays headless** (rule 6). Tile fetching and decoding belong to paint and runtime, never to `layout()`.
- **The accessibility mirror.** The basemap is decorative (hidden from assistive tech). Pins, the map summary and the places list keep working exactly as now.
- **The model never writes URLs that get fetched.** Same rule as `imageHosts`: the host app configures the tile source. A spec can only turn the basemap on or off.
- **Existing specs render the same.** No basemap unless the host configures one.
- Good news: the current outlines are already Web Mercator, which is the projection standard map tiles use, so tiles line up with the existing layers without reprojection.

## 3. Approach

Draw **vector tiles (MVT)** ourselves with Canvas 2D inside the existing map component.

Why vector, not raster PNG tiles: vector tiles can be colored from SayShape's theme tokens (light, dark, host tokens, forced colors), they stay sharp on high-DPI screens, and labels can avoid our pins and controls. Raster tiles would look like a different product dropped into the UI.

Why not MapLibre GL: it renders with WebGL into its own DOM container and is about 300 KB gzipped (measured below). Both break the repo's rules.

### 3.1 Libraries

| Tool | What we use it for | Link | Size (min / gzip)* |
|---|---|---|---|
| `pmtiles` | Read tiles from a single `.pmtiles` file on static hosting using HTTP range requests; also handles ZXY | https://github.com/protomaps/PMTiles · https://docs.protomaps.com/pmtiles/ | 18 KB / 7 KB |
| `@mapbox/vector-tile` + `pbf` | Decode MVT protobuf into layers, features and geometry | https://github.com/mapbox/vector-tile-js · https://github.com/mapbox/pbf | 14 KB / 4 KB |
| Protomaps Basemap (schema + data) | The tile layers we style: `earth`, `water`, `landuse`, `roads`, `buildings`, `places`, `boundaries` | https://docs.protomaps.com/basemaps/layers · https://github.com/protomaps/basemaps | data only |
| `protomaps-leaflet` (**reference only, do not import**) | A Canvas 2D vector-tile renderer with label layout; read its symbolizers and label code as a model for ours | https://github.com/protomaps/protomaps-leaflet | 124 KB / 35 KB, plus Leaflet |
| MapLibre GL JS (**rejected**) | Comparison only | https://maplibre.org | 1,092 KB / 298 KB |
| `go-pmtiles` CLI (dev tool) | Cut a small regional extract for tests and demos (`pmtiles extract … --bbox=… --maxzoom=15`) | https://github.com/protomaps/go-pmtiles · https://docs.protomaps.com/guide/getting-started | not shipped |

*Measured on 2026-12-01 with esbuild `--bundle --minify` and `gzip -9`: pmtiles 4.5.0, @mapbox/vector-tile 3.0.0, pbf 5.2.1, protomaps-leaflet 5.1.0, maplibre-gl 6.20.0. `pmtiles` + `vector-tile` + `pbf` together: 33 KB min / 11 KB gzip.

Dependency choice (decided): **neither**. CLAUDE.md rule 9 says no runtime dependencies, so we wrote our own small MVT decoder (`src/components/map/tiles/decode.ts`, about 200 lines: protobuf varints and zigzag, Tile → Layer → Feature, keys and values, geometry commands) instead of `@mapbox/vector-tile` + `pbf`. No `pmtiles` either: the MVP reads ZXY tiles with `fetch` only; a PMTiles reader comes with the enterprise switch (section 9).

### 3.2 Tile sources (host-configured)

**Decision (2026-12-01): start with the Protomaps hosted API** for development, the docs site, the playground and personal demos. Move to self-hosted PMTiles (or a commercial sponsorship) before any commercial or enterprise use.

Protomaps API facts to build against:
- ZXY URL: `https://api.protomaps.com/tiles/v4/{z}/{x}/{y}.mvt?key=KEY`, max zoom 15 (we overzoom past it).
- A key is required (sign up at protomaps.com). Each key has an allowed-origins list set in the account portal; localhost with a valid key is exempt. Add every dev and staging origin.
- When using ZXY directly we must set `maxzoom: 15` and show the OpenStreetMap attribution ourselves.
- Free for noncommercial use only; commercial use needs a GitHub sponsorship. Usage limits aren't stated on the page: check the FAQ and the account's usage page.

Rules that follow from this:
- **The library never ships a default URL or key.** Each host passes its own (`basemap: tileBasemap({ url, ... })`). The key lives in the host app's config (`.env`), never in the repo or in spec text.
- The SayShape docs site, playground and MCP demo use your own key, restricted to those origins.
- The URL is just configuration, so switching to self-hosted PMTiles later changes one setting, not code.

| Source | Notes | Link |
|---|---|---|
| Self-hosted PMTiles (**recommended default for enterprise**) | One file on S3/CDN, no tile server. Full planet ≈ 100 GB, or extract one region. Tile requests never leave the customer's infrastructure. | https://docs.protomaps.com/pmtiles/cloud-storage · https://maps.protomaps.com/builds |
| Protomaps hosted API | ZXY MVT up to zoom 15, Protomaps schema. Free for noncommercial use; commercial use needs a GitHub sponsorship. Good for the docs site and playground. | https://protomaps.com/api |
| OpenFreeMap | Free, no key, no limits, but **OpenMapTiles schema**, not Protomaps; provided as-is. Phase 3, behind a small schema adapter. | https://openfreemap.org |
| MapTiler, Stadia, others | Commercial, keys required, OpenMapTiles-style schemas. Same adapter as above. | https://wiki.openstreetmap.org/wiki/Vector_tiles |
| `tile.openstreetmap.org` (**do not use**) | Raster only, and heavy use by distributed apps is forbidden by policy. | https://operations.osmfoundation.org/policies/tiles/ |

## 4. Design

### 4.1 Host configuration (not in the spec language)

```ts
import { mapComponents } from "sayshape/map";
import { tileBasemap } from "sayshape/map-tiles";   // new entry point

new SayShape(canvas, {
  components: [...coreComponents, ...mapComponents],
  basemap: tileBasemap({
    url: "https://api.protomaps.com/tiles/v4/{z}/{x}/{y}.mvt?key=KEY", // ZXY only for now; PMTiles later
    maxzoom: 15,                                         // source max; we overzoom past it
    attribution: "© OpenStreetMap contributors",          // required
    // load: (url, signal) => …                          // optional: fetch it yourself (tests, signing)
  }),
});
```

- Web component: `options.basemap`. React/Vue/Svelte: the same option passed through.
- MCP server: `--tiles-url`, `--tiles-attribution`, `--tiles-maxzoom`, and the tile host added to the CSP `connect-src`.
- Without `basemap`, the map renders exactly as today.

### 4.2 Spec language

- `map basemap=streets|none`. Default `streets` when the host configured tiles, otherwise ignored.
- `fit=pins` should now zoom close enough to separate the pins (cap the fit at about zoom 16, with padding).
- Update `index.ts` component docs, `docs/components.md`, the model guide and `languageGuide` output. Tell the model: "With a basemap, a city search can use `fit=pins`; never write tile URLs."

### 4.3 Zoom

- Keep SayShape's `view.zoom` (1 = world fits the box). Tile zoom: `z = floor(log2(view.zoom * boxWidthCss / 256))`, clamped to `[0, source maxzoom]`.
- When a basemap is present, raise `MAX_ZOOM` so the view can reach about z17, which is about 2^16 times the world-fit view. Above the source's maxzoom (15), draw z15 tiles scaled up ("overzoom").
- Keep wheel, pinch, drag and the existing `+`, `−`, `⌂` controls. Zoom around the cursor or pinch center.

### 4.4 Tile manager (`src/components/map/tiles/manager.ts`)

- Work out the visible tiles from the view, plus a one-tile margin.
- Fetch with `fetch` (ZXY; PMTiles later). Use an `AbortController` per tile and abort tiles that scroll out of view.
- Decode with our own decoder (`tiles/decode.ts`). Cache **decoded geometry per tile** in an LRU (start with 256 tiles; measure memory).
- While a tile loads, draw its parent (scaled) or children if cached, so there are no holes. Fall back to the current Natural Earth layer at low zoom or if tiles fail.
- Hook into the engine's existing `invalidate("paint")` and loading states. Mark the map busy while the first tiles load (the accessibility host already has `busy`).
- Phase 2: decode in a Web Worker. Phase 2: cache each tile as an `OffscreenCanvas` bitmap per zoom for smooth panning.

### 4.5 Painting (`src/components/map/tiles/paint.ts`)

Draw order, clipped to the map box:
1. `earth` (land) fill
2. `landuse` (parks, green areas) fill
3. `water` fill
4. `roads`, by `kind` (highway, major, minor, path), widths by zoom, casing for major roads
5. `buildings` at z15 and above, light fill
6. `boundaries`
7. Place and road labels, through the existing `labels.ts` collision code, avoiding pins, pin labels and the zoom controls (the avoid list already exists in `index.ts`)
8. The existing layers: choropleth, bubbles, pins, clusters, spiderfy, tooltips, legend, scale bar
9. Attribution, bottom-right, always visible

All colors come from theme tokens (add `map.land`, `map.water`, `map.park`, `map.road`, `map.roadCasing`, `map.building`, `map.boundary` derived from the theme). Support dark mode, host tokens and forced colors.

### 4.6 Accessibility

- The basemap is decorative: nothing new in the accessibility mirror.
- When the zoom changes a lot, announce politely: "Street level", "City", "Region".
- Pins, the map summary and the places list stay as now.

### 4.6b Inside the MCP view (chat apps)

The MCP view runs in the chat app's sandboxed iframe, which has no origin of its own (see `mcp/src/ui/main.ts`). Two things would block tiles there:

1. **The chat app's CSP.** `mcp/src/server.ts` (`imageCsp`) only declares `resourceDomains` for images. Fetching tiles is a connection, so the view resource must also declare `connectDomains` with the tile host in `_meta.ui.csp`, or the sandbox blocks every request.
2. **The Protomaps key's CORS list.** Requests from the sandbox carry the chat app's sandbox origin (or `null`), not `premmannava.github.io`, and it differs per chat app. A key limited to our sites will be rejected.

Fix: **a tile proxy on our own server**, deployed with the remote MCP server (`deploy/cloudflare` or `deploy/cloud-run`):
- `GET /tiles/{z}/{x}/{y}.mvt` → fetches `api.protomaps.com/tiles/v4/{z}/{x}/{y}.mvt?key=…` with the key held as a server secret, never sent to the browser.
- Validate `z/x/y` (integers, `z` ≤ 15, `x`,`y` < 2^z) so it can't proxy anything else.
- Long edge caching (`Cache-Control: public, max-age=86400` or more): repeat views cost Protomaps nothing.
- `Access-Control-Allow-Origin: *` on the proxy, plus a rate limit per IP.
- The MCP view's basemap URL points at the proxy, and `connectDomains` lists the proxy host.
- A separate key for the proxy (e.g. `sayshape-mcp`); the Protomaps API sees the server, not the browser.

Local `npx sayshape-mcp` (stdio): no proxy, so `--tiles-url` is off unless the user gives their own key, in which case it's their key and their CORS setting.

Quick test before the proxy exists: a throwaway key with `*` origins, deleted afterwards.

### 4.7 Security and privacy

- Fetch only from the host-configured tile URL, never from spec text.
- Tile requests tell the tile provider which area someone is looking at. Document this; self-hosted PMTiles avoids it. Matters for enterprise buyers.
- The tile host must allow CORS, and HTTP range requests for PMTiles.

## 5. Cost and impact

| Area | Impact |
|---|---|
| `sayshape` core bundle | **0 bytes.** New code only in `sayshape/map-tiles`. |
| `sayshape/map` bundle | Small: the basemap hook, the raised zoom cap, label avoidance. Measure it. |
| `sayshape/map-tiles` bundle | About 11 KB gzipped of libraries (measured) plus our renderer. Estimate 10 to 20 KB gzipped; set a budget in `bench-baseline.json`. |
| Network at runtime | Tiles load per view. Measure KB per typical city view in the bench; cache aggressively. |
| Memory | Decoded tile cache. Cap by count and estimated bytes; measure in the browser bench. |
| CPU / frame time | Geometry per frame. Use the existing `npm run bench:scene-browser` approach; target 60 fps while panning on a mid-range laptop. |
| Hosting | Self-hosted planet ≈ 100 GB on object storage, or a regional extract (tens of MB to a few GB). |
| Licensing | OSM data is ODbL: attribution is required on screen. If we ship a modified Protomaps style or tileset under our own name, follow the Protomaps naming guideline (don't call it "Protomaps"). |
| CSP | Hosts must allow the tile host in `connect-src`. |

## 6. Phases

1. **Spike (1–2 days).** A Node test that decodes a saved fixture tile (tests must not hit the network), and a playground page that draws one city (e.g. Tempe or Mangalagiri) from the Protomaps API (`VITE_PROTOMAPS_KEY` in `.env`, already git-ignored via `.env.example`). Check alignment with the existing pins. Build the ZXY path first; the PMTiles reader comes with the enterprise switch.
2. **MVP.** Tile manager, painter layers 1–6, overzoom, attribution, `basemap=` prop, raised zoom cap, `fit=pins` to street level, theme tokens, fallback to Natural Earth. Tests in `sayshape/testing` with fixture tiles; a Playwright visual test at three zooms and in two themes.
3. **Polish.** Labels (places, then road names), worker decoding, bitmap cache, smooth zoom.
4. **Sources.** An OpenMapTiles schema adapter (OpenFreeMap, MapTiler), plus MCP server flags.
5. **Together with host functions (separate plan).** `geocode` and `searchPlaces` so pins come from real data instead of the model.

## 7. Done when

- An existing map spec with no basemap renders exactly as before (snapshot tests unchanged).
- With a basemap configured, "restaurants in Tempe" fits to the pins at street level, with streets visible, pins separate, and labels not overlapping.
- The core bundle is unchanged; the `map-tiles` gzip size is within budget.
- Pan and zoom hold 60 fps in the browser bench; the memory cap holds.
- Light, dark, host tokens and forced colors all look right; attribution is always visible.
- Screen-reader behavior is unchanged apart from the zoom-level announcement.

## 8. Questions for review

1. ~~Optional peer dependencies, or vendor the decoders?~~ Decided: our own decoder, no dependencies (rule 9).
2. ~~Which tile source for the docs site and playground?~~ Decided: Protomaps hosted API (ZXY v4, own key, restricted origins) until enterprise. Still open: what event triggers the switch to self-hosted PMTiles or a sponsorship (first paying customer? first client demo?).
3. ~~Should `basemap=streets` become the default whenever the host configures tiles, or should the model opt in per spec?~~ Decided: default `streets` when the host configured tiles; `basemap=none` opts out.
4. ~~Draw road names in the MVP, or only place names?~~ Decided: place names only (from the tiles' `places` layer, placed around the pins); road names later.

## 9. What was built (December 2026)

Built, on branch `feat/street-level-maps`:

- **Core contract, types only** (`src/basemap.ts`): `Basemap` (`minZoom`, `maxZoom`, `attribution`, `connect(host)`), `BasemapSession` (`draw`, `covers`, `endFrame`, `settled`, `destroy`, `attribution`), `BasemapFrame`, `BasemapPalette`. The engine's new `basemap` option connects it once per instance (and per `picture()` copy), passes it to layout (zoom range) and paint (drawing), calls `endFrame()` after every element has painted (so several maps on one screen add their tiles up before any are let go), waits for this instance's tiles in `imagesLoaded()` (20 s at most) and destroys it. The core bundle grows by a few hundred bytes (measured below).
- **`sayshape/map-tiles`** (`src/components/map/tiles/`, its own build entry and `package.json` export): `tileBasemap({ url, attribution, maxzoom, minzoom, maxViewZoom, load, cacheSize, cacheBytes, timeoutMs, maxRequests })`; `decode.ts` (own MVT decoder, never throws), `style.ts` (Protomaps layers into draw classes, read defensively), `paint.ts` (Canvas 2D, order: sea, earth, parks, water, buildings from z15, road edges, roads by kind with zoom-dependent widths, boundaries), `manager.ts` (visible tiles; wants gathered per engine frame and let go at its end; fetch with `AbortController` and a 15 s timeout; at most 8 requests at once; an LRU shared across engines capped at 256 tiles and about 64 MB, estimated from `StyledTile.bytes`, that never evicts a tile any map drew or asked for in its current or last frame; failed tiles kept out of the LRU; parent fallback up to 6 levels; failures fall back silently to Natural Earth and retry after 30 s, one warning naming only the host). The address must contain `{z}`, `{x}`, `{y}`, be absolute http(s) or a path on the page's own site (no protocol-relative `//host`, spaces or control characters), and only whole numbers are filled in. `attribution` is required.
- **Map** (`src/components/map/`): `basemap=streets|none` (default streets where the host configured tiles; ignored otherwise and for choropleths); zoom cap raised to slippy zoom 18 with a basemap (still `MAX_ZOOM` 128 without); `fit=pins` frames down to zoom 16 (a lone pin at 15) with a basemap; tiles aligned through `worldFrame` (tested against the standard slippy formula at z4–z17); the sea stays the theme's surface where no tile draws (so a world view looks exactly as without a basemap), and the bundled outlines are skipped once cached tiles cover the whole view; tile place names replace the bundled city names; country hits are off over streets; scale bar in feet and meters under 0.1 mi; credit line drawn bottom right whenever tiles show, whole (wrapped onto more lines in a narrow map, never cut). Colors from `basemapPalette(theme)` in `visual.ts` (light, dark, host tokens, forced colors).
- **Accessibility**: nothing new in the mirror; the basemap is decorative.
- **Playground**: `playground/street-map/` (light and dark side by side), key from `SAYSHAPE_PROTOMAPS_KEY` in `.env.local`, kept on the dev server and added by its `/api/tiles` proxy (documented in `.env.example`); without a key it shows the plain map and logs a hint.
- **Tests**: `test/map-tiles-decode.test.ts` (decoder, fuzzed), `test/map-tiles.test.ts` (addresses, alignment, manager, map integration, colors, the playground spec), with tiles encoded in `test/mvt-encode.ts`; no network.
- **Without a basemap** every existing map draws exactly as before: all existing tests pass unchanged, and `test/map-tiles.test.ts` compares draw-call fingerprints of six maps (drawn, zoomed, hovered, clicked) with ones recorded from a3b7eb0, the commit before street maps (`test/fixtures/map-no-basemap.json`, `test/map-baseline.ts`). No visual baseline should change (the visual suite wasn't run locally; it needs Linux).
- **Known cost: the guide.** The `basemap=streets|none` prop line (about 50 tokens) is in the model guide for every host, with street tiles or not (`test/fixtures/guide-full*.txt` updated on purpose). Showing it only where a host has tiles would need a guide option like `GuideOptions.pictures`; left simple for now, and worth doing if guide size matters.

Sizes (`npm run build`, `gzip -9`), before → after:

| File | Before | After |
|---|---|---|
| `dist/sayshape.global.js` (whole core, one file) | 725,857 B / 257,913 B gz | 726,209 B / 258,001 B gz (+352 / +88) |
| core chunk `dist/index-*.js` | 581.65 kB / 174.40 kB gz | 582.22 kB / 174.57 kB gz |
| `dist/map.js` | 470,755 B / 165,447 B gz | 475,586 B / 166,984 B gz (+4,831 / +1,537) |
| `dist/sayshape-map.global.js` | 426,406 B / 162,332 B gz | 430,252 B / 163,852 B gz |
| `dist/map-tiles.js` (new, no imports) | none | 25,436 B / 8,610 B gz |

Changed from the plan:
- Own decoder instead of `@mapbox/vector-tile` + `pbf` (rule 9), and ZXY through `fetch` only, no PMTiles reader.
- Tiles start at zoom 4 (`minzoom`): world views make no requests and stay the bundled outlines.
- No one-tile prefetch margin around the view (it would cost requests against the API's quota); revisit with self-hosted tiles.
- Zoom-band announcements ("Street level", "City") were left out: the basemap adds nothing for screen readers.

Not done yet (follow-ups):
- **MCP**: the tile proxy and the view resource's CSP `connectDomains` (section 4.6b), and `--tiles-*` flags. Nothing in `mcp/` changed; the MCP view still draws the plain map.
- **PMTiles** reader for self-hosting (enterprise), and an OpenMapTiles schema adapter (OpenFreeMap, MapTiler).
- **Labels**: road names, label collision across tiles beyond the current placement, icons.
- **Performance**: decoding in a Web Worker, bitmap caching per tile, smooth zoom; measuring frame time and memory in the browser bench, and a `bench-baseline.json` budget for `map-tiles`.
- **Visual tests**: a Playwright test at three zooms in two themes with fixture tiles (baselines must be made on Linux).

