<script setup lang="ts">
/**
 * One spec running live on the real engine, in one of SayShape's looks (a
 * playground preset, optionally with a brand accent). The look follows the
 * site's light/dark switch unless it pins a scheme. Changing the spec starts
 * it fresh, so nothing typed or chosen in one example leaks into the next.
 * With `stream`, each spec builds line by line the first time it's shown, as
 * it would arrive from a model; its finished height is reserved first so the
 * page doesn't jump. Reduced motion shows it finished at once.
 */
import { computed, onBeforeUnmount, onMounted, ref, watch } from "vue";
import { loadThemeFonts, resolveTheme } from "../../../../playground/appearance/presets";
import type { Look } from "../../../examples/home";
import { useSayShape } from "../sayshape/useSayShape";
import { isSiteDark, prefersReducedMotion, type SayShape } from "../sayshape/runtime";

const props = defineProps<{ spec: string; look: Look; label: string; eager?: boolean; stream?: boolean }>();
const emit = defineEmits<{ ready: [ui: SayShape]; action: [name: string, value: unknown]; change: [key: string] }>();

const root = ref<HTMLElement | null>(null);
/**
 * The finished screen's height, held while it streams so what's below doesn't
 * move. Held exactly (not as a minimum): half-built screens can run taller, as
 * a row's first child fills the width until its siblings arrive.
 */
const reserve = ref(0);
let run = { cancelled: true };
const canvas = ref<HTMLCanvasElement | null>(null);
const dark = ref(false);
const theme = computed(() => resolveTheme(props.look.preset, props.look.scheme ?? (dark.value ? "dark" : "light"), props.look.accent ? [props.look.accent] : null).theme);

let observer: MutationObserver | null = null;
onMounted(() => {
  dark.value = isSiteDark();
  observer = new MutationObserver(() => { dark.value = isSiteDark(); });
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });
});
onBeforeUnmount(() => observer?.disconnect());

function applyTheme(ui: SayShape) {
  const t = theme.value;
  ui.setTheme(t);
  // Studio draws with Inter; redraw once it has loaded so the first frame's fallback doesn't stay.
  loadThemeFonts(t, () => { if (sayshape.value === ui) ui.setTheme(t); });
}

const wait = (ms: number, mine: { cancelled: boolean }) => new Promise<boolean>((done) => setTimeout(() => done(!mine.cancelled), ms));

/** Show a spec: at once, or (with `stream`) line by line after reserving its finished height. */
async function show(ui: SayShape, spec: string) {
  run.cancelled = true;
  const mine = (run = { cancelled: false });
  if (!props.stream || prefersReducedMotion()) {
    reserve.value = 0;
    ui.setSpec(spec, { resetState: true });
    return;
  }
  // Measure the finished screen once it has its final width (a frame after it's created).
  await new Promise((done) => requestAnimationFrame(done));
  if (mine.cancelled) return;
  ui.setSpec(spec, { resetState: true });
  ui.renderNow();
  reserve.value = canvas.value?.getBoundingClientRect().height ?? 0;
  ui.setSpec("", { resetState: true });
  ui.beginStream();
  for (const line of spec.split("\n")) {
    ui.push(line + "\n");
    if (!(await wait(45, mine))) return;
  }
  ui.endStream();
  reserve.value = 0;
}
onBeforeUnmount(() => { run.cancelled = true; });

const { sayshape, failed } = useSayShape(canvas, (ui) => {
  applyTheme(ui);
  void show(ui, props.spec);
  const offs = [
    ui.on("action", ({ name, value }) => emit("action", name, value)),
    ui.on("change", ({ key }) => emit("change", key)),
  ];
  emit("ready", ui);
  return () => offs.forEach((off) => off());
}, { lazy: props.eager ? undefined : root, followSiteTheme: () => false, padding: "auto" });

watch(theme, () => { if (sayshape.value) applyTheme(sayshape.value); });
watch(() => props.spec, (spec) => { if (sayshape.value) void show(sayshape.value, spec); });

defineExpose({ sayshape, reset: () => { if (sayshape.value) void show(sayshape.value, props.spec); } });
</script>

<template>
  <div ref="root" class="live">
    <div class="sayshape-canvas-wrap" :style="reserve ? { height: `${reserve}px`, overflow: 'hidden' } : undefined"><canvas ref="canvas" :aria-label="label"></canvas></div>
    <p v-if="failed" class="live-failed">This demo couldn't start: {{ failed }}</p>
  </div>
</template>

<style scoped>
.live { border-radius: inherit }
.live canvas { display: block }
.live canvas:focus-visible { outline: 2px solid var(--vp-c-brand-1); outline-offset: 4px; border-radius: 6px }
@media (max-width: 560px) { .live { padding: 10px } }
.live-failed { margin: 0; padding: 12px; font-size: 14px; color: var(--sayshape-bad) }
</style>
