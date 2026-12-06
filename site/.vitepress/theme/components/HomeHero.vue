<script setup lang="ts">
/**
 * The landing page's hero: a saved answer replayed on the real engine. The
 * question types in, the spec streams in line by line (the engine draws each
 * line as it lands), then a cursor drags the tip slider and flips a switch
 * through the engine's own pointer handling. No model runs on this site, and nothing is sent anywhere.
 *
 * It plays once, on its own. The screen's final height is measured first
 * and reserved, so the page doesn't jump as lines land. Touching the screen
 * ends the recording and hands it over. With reduced motion the finished
 * screen is shown at once.
 */
import { onBeforeUnmount, ref } from "vue";
import { heroAsk, heroSteps, heroSpec } from "../../../examples/home";
import { useSayShape } from "../sayshape/useSayShape";
import { prefersReducedMotion, type SayShape } from "../sayshape/runtime";

type Phase = "asking" | "writing" | "using" | "done";

const LINES = heroSpec.split("\n");
const phase = ref<Phase>("asking");
const typed = ref("");
const reserve = ref(0);
const cursor = ref({ x: 0, y: 0, on: false, pressing: false });

const root = ref<HTMLElement | null>(null);
const stage = ref<HTMLElement | null>(null);
const canvas = ref<HTMLCanvasElement | null>(null);

let run = { cancelled: false };

/** Wait; resolves false if this run was cancelled meanwhile. */
function wait(ms: number, mine: { cancelled: boolean }): Promise<boolean> {
  return new Promise((done) => setTimeout(() => done(!mine.cancelled), ms));
}

/** A slider's track, in stage coordinates, from the engine's own hit regions. */
function track(ui: SayShape, bind: string) {
  const hit = ui.hitRegions.find((h) => h.box.node.type === "slider" && h.box.node.props.bind === bind);
  if (!hit || !canvas.value || !stage.value) return null;
  const c = canvas.value.getBoundingClientRect();
  const s = stage.value.getBoundingClientRect();
  const min = Number(hit.box.node.props.min ?? 0), max = Number(hit.box.node.props.max ?? 100);
  // The handle travels between the track's ends, inset by its radius (see slider in src/components/input.ts).
  const left = c.left - s.left + hit.box.x + 9, width = hit.box.w - 18;
  return { xOf: (v: number) => left + ((v - min) / (max - min)) * width, y: c.top - s.top + hit.box.y + hit.box.h / 2 };
}

/** The middle of the nth switch, in stage coordinates. */
function switchAt(ui: SayShape, index: number) {
  const hit = ui.hitRegions.filter((h) => h.box.node.type === "switch")[index];
  if (!hit || !canvas.value || !stage.value) return null;
  const c = canvas.value.getBoundingClientRect();
  const s = stage.value.getBoundingClientRect();
  return { x: c.left - s.left + hit.box.x + hit.box.w / 2, y: c.top - s.top + hit.box.y + hit.box.h / 2 };
}

function pointer(type: string, x: number, y: number) {
  const s = stage.value?.getBoundingClientRect();
  if (!s || !canvas.value) return;
  canvas.value.dispatchEvent(new PointerEvent(type, { clientX: s.left + x, clientY: s.top + y, pointerId: 1, bubbles: true, isPrimary: true, pointerType: "mouse", buttons: type === "pointerup" ? 0 : 1 }));
}

/** Draw the finished screen once to learn its height, so the stage can hold that space while it streams. */
function measure(ui: SayShape) {
  ui.setSpec(heroSpec, { resetState: true });
  ui.renderNow();
  reserve.value = canvas.value?.getBoundingClientRect().height ?? 0;
}

async function play() {
  const ui = sayshape.value;
  if (!ui) return;
  run.cancelled = true;
  const mine = (run = { cancelled: false });
  const still = prefersReducedMotion();
  cursor.value = { ...cursor.value, on: false, pressing: false };

  measure(ui);
  phase.value = "asking";
  ui.setSpec("", { resetState: true });
  if (still) typed.value = heroAsk;
  else {
    for (let n = 0; n <= heroAsk.length; n += 2) {
      typed.value = heroAsk.slice(0, n);
      if (!(await wait(16, mine))) return;
    }
    typed.value = heroAsk;
    if (!(await wait(300, mine))) return;
  }

  phase.value = "writing";
  ui.beginStream();
  if (still) ui.push(heroSpec);
  else {
    for (const line of LINES) {
      ui.push(line + "\n");
      if (!(await wait(70, mine))) return;
    }
  }
  ui.endStream();
  phase.value = "using";
  if (still) { phase.value = "done"; return; }

  if (!(await wait(800, mine))) return;
  for (const step of heroSteps) {
    if (step.kind === "toggle") {
      const at = switchAt(ui, step.index);
      if (!at) break;
      cursor.value = { x: at.x, y: at.y, on: true, pressing: false };
      if (!(await wait(750, mine))) return;
      cursor.value = { ...cursor.value, pressing: true };
      pointer("pointermove", at.x, at.y);
      pointer("pointerdown", at.x, at.y);
      if (!(await wait(120, mine))) { pointer("pointerup", at.x, at.y); return; }
      pointer("pointerup", at.x, at.y);
      cursor.value = { ...cursor.value, pressing: false };
      if (!(await wait(1100, mine))) return;
      continue;
    }
    const t = track(ui, step.bind);
    if (!t) break;
    const from = Number(ui.state.get(step.bind));
    const x0 = t.xOf(from), x1 = t.xOf(step.to);
    cursor.value = { x: x0, y: t.y, on: true, pressing: false };
    if (!(await wait(750, mine))) return;
    cursor.value = { ...cursor.value, pressing: true };
    pointer("pointermove", x0, t.y);
    pointer("pointerdown", x0, t.y);
    const steps = 12;
    for (let k = 1; k <= steps; k++) {
      const x = x0 + ((x1 - x0) * k) / steps;
      pointer("pointermove", x, t.y);
      cursor.value = { ...cursor.value, x };
      if (!(await wait(60, mine))) { pointer("pointerup", x, t.y); return; }
    }
    pointer("pointerup", x1, t.y);
    cursor.value = { ...cursor.value, pressing: false };
    if (!(await wait(1100, mine))) return;
  }
  cursor.value = { ...cursor.value, on: false };
  phase.value = "done";
}

/** Someone touched the screen themselves: stop the recording and hand them the finished screen. */
function takeOver(e: Event) {
  if (!e.isTrusted || phase.value === "done") return;
  run.cancelled = true;
  cursor.value = { ...cursor.value, on: false, pressing: false };
  typed.value = heroAsk;
  if (phase.value === "asking" || phase.value === "writing") sayshape.value?.setSpec(heroSpec);
  phase.value = "done";
}

const { sayshape } = useSayShape(canvas, (ui) => {
  const c = canvas.value!;
  c.addEventListener("pointerdown", takeOver);
  c.addEventListener("keydown", takeOver);
  void play();
  return () => { c.removeEventListener("pointerdown", takeOver); c.removeEventListener("keydown", takeOver); };
}, { lazy: root, padding: "auto" });

onBeforeUnmount(() => { run.cancelled = true; });
</script>

<template>
  <div ref="root" class="hh">
    <div class="hh-body">
    <p class="hh-ask"><span>{{ typed || " " }}</span></p>
    <div ref="stage" class="hh-stage" :style="reserve ? { minHeight: `${reserve}px` } : undefined">
      <div class="sayshape-canvas-wrap"><canvas ref="canvas" aria-label="The AI's answer: each person's share of the dinner bill, with a tip slider and a drinks switch per person, drawn by SayShape"></canvas></div>
      <span class="hh-cursor" :class="{ on: cursor.on, pressing: cursor.pressing }" :style="{ transform: `translate(${cursor.x}px, ${cursor.y}px)` }" aria-hidden="true">
        <svg width="22" height="26" viewBox="0 0 22 26"><path d="M2 2l17 11-7.5 1.6L15 22.5l-3.4 1.5-3.6-8.1L2 21z" fill="#171B32" stroke="#FFFFFF" stroke-width="1.6" stroke-linejoin="round" /></svg>
      </span>
    </div>
    </div>
  </div>
</template>

<style scoped>
.hh { display: flex; flex-direction: column; border-radius: 24px; background: var(--vp-c-bg-alt); box-shadow: 0 0 0 1px var(--vp-c-divider), var(--ss-lift); overflow: hidden }
.hh-body { display: flex; flex-direction: column; padding: clamp(16px, 2.2vw, 28px) }
.hh-ask { display: flex; justify-content: flex-end; margin: 0 0 20px; padding-left: 15% }
.hh-ask span { padding: 12px 18px; border-radius: 20px 20px 6px 20px; background: var(--vp-button-brand-bg); color: var(--vp-button-brand-text); font-size: 15px; line-height: 1.45 }
.hh-stage { position: relative; border-radius: 20px; background: var(--sayshape-panel); padding: clamp(8px, 1.6vw, 20px); box-shadow: 0 0 0 1px var(--vp-c-divider), 0 20px 40px -32px var(--ss-shadow) }
.hh-stage canvas { display: block }
.hh-stage canvas:focus-visible { outline: 2px solid var(--vp-c-brand-1); outline-offset: 4px; border-radius: 6px }
.hh-cursor { position: absolute; left: 0; top: 0; margin: -4px 0 0 -6px; z-index: 2; pointer-events: none; opacity: 0; transition: transform 0.55s cubic-bezier(0.3, 0.7, 0.2, 1), opacity 0.2s }
.hh-cursor.pressing { transition: transform 0.05s linear, opacity 0.2s }
.hh-cursor.on { opacity: 1 }
.hh-cursor svg { display: block; filter: drop-shadow(0 2px 3px rgba(0, 0, 0, 0.25)) }

@media (max-width: 560px) {
  .hh-ask { padding-left: 8%; margin-bottom: 14px }
  .hh-ask span { font-size: 15px; padding: 10px 14px }
  .hh-stage { border-radius: 16px }
  .hh { border-radius: 18px }
  .hh-body { padding: 12px }
}
@media (prefers-reduced-motion: reduce) {
  .hh-cursor { transition: none }
}
</style>
