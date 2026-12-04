/**
 * Draw-call fingerprints of maps without a basemap, to check they draw exactly
 * as they did before street maps (test/fixtures/map-no-basemap.json, recorded
 * from a3b7eb0, the commit before them). Each spec is drawn, zoomed in hard
 * with the wheel, hovered and clicked; the hash covers every draw call and the
 * state after. To record them from another checkout, call mapFingerprints
 * with that checkout's render (src/testing) and its core and map components.
 * A change here that is meant to change how maps draw updates the fixture.
 */
import { createHash } from "node:crypto";
import type { ComponentDef } from "../src/component";
import type { render as renderFn } from "../src/testing";

export const BASELINE_SPECS = [
  `state s=""\nmap bind=s fit=pins cluster=true controls=true\n  pin "Phoenix" lat=33.4484 lon=-112.074 tone=bad size=9`,
  `map fit=pins controls=true\n  pin "A" lat=33.4255 lon=-111.94\n  pin "B" lat=33.4262 lon=-111.9372\n  pin "C" lat=33.4231 lon=-111.9391`,
  `state rows=[{n:"NYC",la:40.7,lo:-74,v:3},{n:"LA",la:34,lo:-118,v:9},{n:"Chicago",la:41.8,lo:-87.6,v:5}]\nmap kind=bubble items=rows lat=la lon=lo label=n value=v fit=pins controls=true`,
  `map\n  pin "Paris" lat=48.85 lon=2.35`,
  `map route=true fit=pins\n  pin "A" lat=48.85 lon=2.35\n  pin "B" lat=51.5 lon=-0.12`,
  `state rows=[{c:"Japan",v:3},{c:"Brazil",v:8}]\nmap kind=choropleth items=rows region=c value=v`,
];

export function mapFingerprints(render: typeof renderFn, components: ComponentDef[]): string[] {
  return BASELINE_SPECS.map((spec) => {
    const ui = render(spec, { components, width: 700 });
    const b = ui.find({ type: "map" }).box!;
    const parts: string[] = [JSON.stringify(ui.drawOps)];
    for (let k = 0; k < 30; k++) ui.wheel(b.x + b.w / 2, b.y + b.h / 2, -600);
    parts.push(JSON.stringify(ui.drawOps));
    ui.hover(b.x + b.w / 3, b.y + b.h / 2);
    parts.push(JSON.stringify(ui.drawOps));
    ui.click(b.x + b.w / 3, b.y + b.h / 2);
    parts.push(JSON.stringify(ui.drawOps), JSON.stringify(ui.sayshape.state.snapshot()), String(ui.diagnostics.length));
    ui.destroy();
    return createHash("sha1").update(parts.join("|")).digest("hex");
  });
}
