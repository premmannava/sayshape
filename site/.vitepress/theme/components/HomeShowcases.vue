<script setup lang="ts">
/**
 * The landing page's example gallery: four saved answers to four different
 * questions (site/examples/home.ts), each drawn live by the engine in its own
 * look. Picking another starts its screen fresh.
 */
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from "vue";
import { prefersReducedMotion } from "../sayshape/runtime";
import { showcases } from "../../../examples/home";
import LiveDemo from "./LiveDemo.vue";

const active = ref(0);
const tabs = ref<HTMLButtonElement[]>([]);
const current = computed(() => showcases[active.value]!);

const panel = ref<HTMLElement | null>(null);
const bar = ref<HTMLElement | null>(null);
/** Where the sliding pill behind the selected tab sits; null until measured, when the selected tab draws its own. */
const pill = ref<{ x: number; y: number; w: number; h: number } | null>(null);

function placePill() {
  const tab = tabs.value[active.value];
  if (!tab) return;
  pill.value = { x: tab.offsetLeft, y: tab.offsetTop, w: tab.offsetWidth, h: tab.offsetHeight };
}

function pick(i: number) {
  if (i === active.value) return;
  active.value = i;
  // A soft cross-fade into the new answer, which then streams in as before.
  if (!prefersReducedMotion()) panel.value?.animate([{ opacity: 0.25, transform: "translateY(8px)" }, { opacity: 1, transform: "none" }], { duration: 420, easing: "cubic-bezier(0.2, 0.7, 0.2, 1)" });
}

watch(active, () => nextTick(placePill));
let resizer: ResizeObserver | null = null;
onMounted(() => {
  placePill();
  if (typeof ResizeObserver !== "undefined" && bar.value) {
    resizer = new ResizeObserver(placePill);
    resizer.observe(bar.value);
  }
});
onBeforeUnmount(() => resizer?.disconnect());

/** Arrow keys, Home and End move between the tabs, as a tab list should. */
async function onKey(e: KeyboardEvent, i: number) {
  const n = showcases.length;
  const to = e.key === "ArrowRight" || e.key === "ArrowDown" ? (i + 1) % n
    : e.key === "ArrowLeft" || e.key === "ArrowUp" ? (i - 1 + n) % n
    : e.key === "Home" ? 0 : e.key === "End" ? n - 1 : -1;
  if (to < 0) return;
  e.preventDefault();
  pick(to);
  await nextTick();
  tabs.value[to]?.focus();
}
</script>

<template>
  <div class="gx">
    <div ref="bar" class="gx-bar">
      <div class="gx-tabs" :class="{ sliding: pill }" role="tablist" aria-label="Example answers">
        <span v-if="pill" class="gx-pill" aria-hidden="true" :style="{ transform: `translate(${pill.x}px, ${pill.y}px)`, width: `${pill.w}px`, height: `${pill.h}px` }"></span>
        <button
          v-for="(s, i) in showcases"
          :id="`gx-tab-${s.id}`"
          :key="s.id"
          ref="tabs"
          type="button"
          role="tab"
          :aria-selected="i === active"
          aria-controls="gx-panel"
          :tabindex="i === active ? 0 : -1"
          class="gx-tab"
          @click="pick(i)"
          @keydown="onKey($event, i)"
        >{{ s.kind }}</button>
      </div>
    </div>

    <div id="gx-panel" ref="panel" class="gx-panel" role="tabpanel" :aria-labelledby="`gx-tab-${current.id}`">
      <p class="gx-ask"><span>{{ current.ask }}</span></p>
      <LiveDemo class="gx-live" stream :spec="current.spec" :look="current.look" :label="`The answer to “${current.ask}”, drawn by SayShape`" />
    </div>
  </div>
</template>

<style scoped>
.gx-bar { margin-bottom: 28px; overflow-x: auto; scrollbar-width: none }
.gx-bar::-webkit-scrollbar { display: none }
.gx-tabs { display: inline-flex; gap: 4px; padding: 4px; border-radius: 999px; background: var(--ss-card); box-shadow: inset 0 0 0 1px var(--vp-c-divider) }
.gx-tab { flex: none; min-height: 40px; padding: 0 18px; border: 0; border-radius: 999px; background: none; color: var(--vp-c-text-2); font: 500 15px var(--vp-font-family-base); white-space: nowrap; cursor: pointer }
.gx-tabs { position: relative }
.gx-tab { position: relative; z-index: 1; transition: color 0.2s }
.gx-tab:hover { color: var(--vp-c-text-1) }
.gx-pill { position: absolute; left: 0; top: 0; border-radius: inherit; background: var(--vp-c-text-1); transition: transform 0.35s cubic-bezier(0.3, 0.7, 0.2, 1), width 0.35s cubic-bezier(0.3, 0.7, 0.2, 1) }
.gx-tabs.sliding .gx-tab[aria-selected="true"] { background: none; box-shadow: none }
.gx-tab[aria-selected="true"] { background: var(--vp-c-text-1); color: var(--ss-on-ink) }
.gx-tab:focus-visible { outline: 2px solid var(--vp-c-text-1); outline-offset: 2px }

.gx-panel { border-radius: var(--ss-radius); background: var(--ss-card); box-shadow: 0 0 0 1px var(--vp-c-divider), var(--ss-lift); overflow: hidden; padding: clamp(16px, 2.4vw, 32px) }
.gx-ask { display: flex; justify-content: flex-end; margin: 0 0 20px; padding-left: 15% }
.gx-ask span { padding: 12px 18px; border-radius: 18px 18px 6px 18px; background: var(--vp-c-bg-elv); box-shadow: inset 0 0 0 1px var(--vp-c-border); color: var(--vp-c-text-1); font-size: 15px; line-height: 1.45 }

@media (prefers-reduced-motion: reduce) {
  .gx-pill { transition: none }
}
@media (max-width: 560px) {
  /* Two by two, so every tab shows. */
  .gx-bar { margin-bottom: 20px }
  .gx-tabs { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); width: 100%; border-radius: 16px }
  .gx-tab { padding: 0 12px; border-radius: 12px; font-size: 14px }
  .gx-pill { border-radius: 12px }
  .gx-panel { border-radius: 18px; padding: 12px }
  .gx-ask { padding-left: 8%; margin-bottom: 14px }
  .gx-ask span { font-size: 15px; padding: 10px 14px }
}
</style>
