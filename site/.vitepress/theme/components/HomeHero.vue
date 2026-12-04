<script setup lang="ts">
/**
 * The landing page's hero: a saved answer replayed on the real engine. The
 * question types in, the spec streams in line by line (the engine draws each
 * line as it lands), then a cursor drags two sliders through the engine's own
 * pointer handling. No model runs on this site, and nothing is sent anywhere.
 *
 * The screen's final height is measured first and reserved, so the page
 * doesn't jump as lines land. One button pauses, resumes and replays.
 * Touching the screen ends the recording and hands it over. With reduced
 * motion the finished screen is shown at once.
 */
import { computed, onBeforeUnmount, ref } from "vue";
import { heroAsk, heroDrags, heroSpec } from "../../../examples/home";
import { useSayShape } from "../sayshape/useSayShape";
import { prefersReducedMotion, type SayShape } from "../sayshape/runtime";
import { highlightSpec } from "../sayshape/highlight";

type Phase = "asking" | "writing" | "using" | "done";

const LINES = heroSpec.split("\n");
const phase = ref<Phase>("asking");
const typed = ref("");
const paused = ref(false);
const specOpen = ref(false);
const sent = ref("");
const reserve = ref(0);
const cursor = ref({ x: 0, y: 0, on: false, pressing: false });

const root = ref<HTMLElement | null>(null);
const stage = ref<HTMLElement | null>(null);
const canvas = ref<HTMLCanvasElement | null>(null);
const specHtml = highlightSpec(heroSpec);

/** Announced on phase changes only, never per line. */
const status = computed(() =>
  sent.value ? sent.value
  : phase.value === "asking" ? "Asking"
  : phase.value === "writing" ? "The AI is writing its answer"
  : `${LINES.length} lines, drawn as they arrived. Try the sliders.`);
const running = computed(() => phase.value !== "done" && !paused.value);
const playLabel = computed(() => (running.value ? "Pause" : phase.value === "done" ? "Replay" : "Resume"));

let run = { cancelled: false };

/** Wait, counting only the time the demo isn't paused. Resolves false if this run was cancelled. */
function wait(ms: number, mine: { cancelled: boolean }): Promise<boolean> {
  return new Promise((done) => {
    let left = ms;
    let last = performance.now();
    const tick = () => {
      if (mine.cancelled) return done(false);
      const now = performance.now();
      if (!paused.value) left -= now - last;
      last = now;
      if (left <= 0) return done(true);
      setTimeout(tick, Math.min(40, left));
    };
    tick();
  });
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
  paused.value = false;
  sent.value = "";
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
  for (const d of heroDrags) {
    const t = track(ui, d.bind);
    if (!t) break;
    const from = Number(ui.state.get(d.bind));
    const x0 = t.xOf(from), x1 = t.xOf(d.to);
    cursor.value = { x: x0, y: t.y, on: true, pressing: false };
    if (!(await wait(750, mine))) return;
    cursor.value = { ...cursor.value, pressing: true };
    pointer("pointermove", x0, t.y);
    pointer("pointerdown", x0, t.y);
    const steps = 18;
    for (let k = 1; k <= steps; k++) {
      const x = x0 + ((x1 - x0) * k) / steps;
      pointer("pointermove", x, t.y);
      cursor.value = { ...cursor.value, x };
      if (!(await wait(45, mine))) { pointer("pointerup", x, t.y); return; }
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
  paused.value = false;
  phase.value = "done";
}

function onPlay() {
  if (phase.value === "done") { void play(); return; }
  paused.value = !paused.value;
}

const { sayshape } = useSayShape(canvas, (ui) => {
  // "Share the plan" can only send a named action; a real app would decide what sharing does.
  const offAction = ui.on("action", ({ name }) => {
    sent.value = `The screen sent “${name}” to the page. In your app, your code decides what that does.`;
  });
  const c = canvas.value!;
  c.addEventListener("pointerdown", takeOver);
  c.addEventListener("keydown", takeOver);
  void play();
  return () => { offAction(); c.removeEventListener("pointerdown", takeOver); c.removeEventListener("keydown", takeOver); };
}, { lazy: root, padding: "auto" });

onBeforeUnmount(() => { run.cancelled = true; });
</script>

<template>
  <figure ref="root" class="hh">
    <p class="hh-ask"><span>{{ typed || " " }}</span></p>
    <div ref="stage" class="hh-stage" :style="reserve ? { minHeight: `${reserve}px` } : undefined">
      <div class="sayshape-canvas-wrap"><canvas ref="canvas" aria-label="The AI's answer: an app launch budget planner with three sliders, drawn by SayShape"></canvas></div>
      <span class="hh-cursor" :class="{ on: cursor.on, pressing: cursor.pressing }" :style="{ transform: `translate(${cursor.x}px, ${cursor.y}px)` }" aria-hidden="true">
        <svg width="22" height="26" viewBox="0 0 22 26"><path d="M2 2l17 11-7.5 1.6L15 22.5l-3.4 1.5-3.6-8.1L2 21z" fill="#171B32" stroke="#FFFFFF" stroke-width="1.6" stroke-linejoin="round" /></svg>
      </span>
    </div>
    <figcaption class="hh-foot">
      <span class="hh-status" aria-live="polite">{{ status }}</span>
      <span class="hh-actions">
        <button type="button" class="hh-btn" :aria-expanded="specOpen" aria-controls="hero-spec" @click="specOpen = !specOpen">{{ specOpen ? "Hide the spec" : "Show the spec" }}</button>
        <button type="button" class="hh-btn" @click="onPlay">{{ playLabel }}</button>
      </span>
    </figcaption>
    <div v-if="specOpen" id="hero-spec" class="hh-spec" tabindex="0" role="region" aria-label="The SayShape spec the AI wrote"><pre><code v-html="specHtml"></code></pre></div>
  </figure>
</template>

<style scoped>
.hh { margin: 0; display: flex; flex-direction: column }
.hh-ask { display: flex; justify-content: flex-end; margin: 0 0 20px; padding-left: 15% }
.hh-ask span { padding: 12px 18px; border-radius: 20px 20px 6px 20px; background: var(--vp-c-bg-alt); color: var(--vp-c-text-1); font-size: 16px; line-height: 1.45 }
.hh-stage { position: relative; border-radius: 20px; background: var(--sayshape-panel); padding: clamp(8px, 1.6vw, 20px); box-shadow: 0 0 0 1px var(--vp-c-divider), 0 30px 60px -40px var(--ss-shadow) }
.hh-stage canvas { display: block }
.hh-stage canvas:focus-visible { outline: 2px solid var(--vp-c-brand-1); outline-offset: 4px; border-radius: 6px }
.hh-cursor { position: absolute; left: 0; top: 0; margin: -4px 0 0 -6px; z-index: 2; pointer-events: none; opacity: 0; transition: transform 0.55s cubic-bezier(0.3, 0.7, 0.2, 1), opacity 0.2s }
.hh-cursor.pressing { transition: transform 0.05s linear, opacity 0.2s }
.hh-cursor.on { opacity: 1 }
.hh-cursor svg { display: block; filter: drop-shadow(0 2px 3px rgba(0, 0, 0, 0.25)) }

.hh-foot { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 4px 16px; margin-top: 10px }
.hh-status { flex: 1 1 240px; font-size: 14px; line-height: 1.45; color: var(--vp-c-text-2) }
.hh-actions { display: inline-flex; gap: 4px; margin: 0 -10px 0 auto }
.hh-btn { min-height: 44px; padding: 0 10px; border: 0; border-radius: 8px; background: none; color: var(--vp-c-text-1); font: 500 14px var(--vp-font-family-base); cursor: pointer }
.hh-btn:hover { color: var(--vp-c-brand-1) }
.hh-btn:focus-visible { outline: 2px solid var(--vp-c-brand-1); outline-offset: 0 }

.hh-spec { margin-top: 8px; max-height: 360px; overflow: auto; border-radius: 14px; background: var(--ss-code-bg) }
.hh-spec:focus-visible { outline: 2px solid var(--vp-c-brand-1); outline-offset: 2px }
.hh-spec pre { margin: 0; padding: 16px 18px; font: 12.5px/1.7 var(--vp-font-family-mono); color: var(--ss-code-ink); white-space: pre }
.hh-spec :deep(.tk-tag) { color: var(--ss-code-tag) }
.hh-spec :deep(.tk-kw) { color: var(--ss-code-kw) }
.hh-spec :deep(.tk-prop) { color: var(--ss-code-ink) }
.hh-spec :deep(.tk-str) { color: var(--ss-code-str) }
.hh-spec :deep(.tk-expr) { color: var(--ss-code-expr) }
.hh-spec :deep(.tk-com) { color: var(--ss-code-com) }

@media (max-width: 560px) {
  .hh-ask { padding-left: 8%; margin-bottom: 14px }
  .hh-ask span { font-size: 15px; padding: 10px 14px }
  .hh-stage { border-radius: 16px }
}
@media (prefers-reduced-motion: reduce) {
  .hh-cursor { transition: none }
}
</style>
