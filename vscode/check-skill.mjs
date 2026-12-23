// Every sayshape block in the skill, the README and the sample must draw with nothing to fix.
import { readFileSync } from "node:fs";
import { coreComponents, needsFix } from "sayshape";
import { sceneComponents } from "sayshape/scene";
import { render } from "sayshape/testing";

let bad = 0, count = 0;
for (const file of ["skills/sayshape-markdown/SKILL.md", "README.md", "sample.md"]) {
  for (const [, spec] of readFileSync(file, "utf8").matchAll(/^```sayshape\n([\s\S]*?)^```/gm)) {
    count++;
    const ui = render(spec, { components: [...coreComponents, ...sceneComponents], presets: true, behavior: true, width: 640 });
    for (const p of ui.diagnostics.filter(needsFix)) { bad++; console.error(`${file}: block ${count}, line ${p.line}: ${p.message}`); }
  }
}
console.log(`${count} blocks checked, ${bad} problems`);
if (bad || !count) process.exit(1);
