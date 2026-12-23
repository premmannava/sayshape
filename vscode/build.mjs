import { writeFileSync } from "node:fs";
import { build } from "esbuild";
import { Registry, assembleGuide, coreComponents, fullGuide } from "sayshape";

await build({ entryPoints: ["src/web.js"], outfile: "dist/web.js", bundle: true, format: "cjs", platform: "browser", external: ["vscode"], minify: true });
await build({ entryPoints: ["src/node.js"], outfile: "dist/node.js", bundle: true, format: "cjs", platform: "node", external: ["vscode"], minify: true });
await build({ entryPoints: ["src/preview.js"], outfile: "dist/preview.js", bundle: true, format: "iife", platform: "browser", target: "es2020", minify: true, legalComments: "none" });

// The skill's reference comes from the engine this extension ships, so the two always agree.
const registry = new Registry();
for (const c of coreComponents) registry.register(c);
const guide = fullGuide(registry);
const report = assembleGuide(registry, ["report"], { presets: true }).text;
const start = guide.indexOf("\nFORMAT\n"), reportStart = report.indexOf("EXAMPLE\n");
if (start < 0 || reportStart < 0) throw new Error("The guide's layout changed: update the headings this looks for");
writeFileSync("skills/sayshape-markdown/reference.md",
  "# SayShape reference\n\nEvery element, property and function. In a Markdown file, `emit:` actions have no effect, and advice about chat apps doesn't apply. Where this and SKILL.md differ, follow SKILL.md.\n\nREPORT (one element that builds filters, figures, charts and a table)\n" + report.slice(reportStart) + "\n" + guide.slice(start) + "\n");
