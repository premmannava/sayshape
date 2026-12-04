<script setup lang="ts">
/**
 * The landing page's example gallery: four saved answers to four different
 * questions (site/examples/home.ts), each drawn live by the engine in its own
 * look. Picking another starts its screen fresh.
 */
import { computed, nextTick, ref } from "vue";
import { showcases } from "../../../examples/home";
import LiveDemo from "./LiveDemo.vue";

const active = ref(0);
const tabs = ref<HTMLButtonElement[]>([]);
const current = computed(() => showcases[active.value]!);

function pick(i: number) {
  if (i === active.value) return;
  active.value = i;
}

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
    <div class="gx-bar">
      <div class="gx-tabs" role="tablist" aria-label="Example answers">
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

    <div id="gx-panel" class="gx-panel" role="tabpanel" :aria-labelledby="`gx-tab-${current.id}`">
      <p class="gx-ask"><span>{{ current.ask }}</span></p>
      <LiveDemo class="gx-live" :spec="current.spec" :look="current.look" :label="`The answer to “${current.ask}”, drawn by SayShape`" />
    </div>
  </div>
</template>

<style scoped>
.gx-bar { margin-bottom: 28px; overflow-x: auto; scrollbar-width: none }
.gx-bar::-webkit-scrollbar { display: none }
.gx-tabs { display: inline-flex; gap: 4px; padding: 4px; border-radius: 999px; background: var(--vp-c-bg-alt) }
.gx-tab { flex: none; min-height: 40px; padding: 0 18px; border: 0; border-radius: 999px; background: none; color: var(--vp-c-text-2); font: 500 15px var(--vp-font-family-base); white-space: nowrap; cursor: pointer }
.gx-tab:hover { color: var(--vp-c-text-1) }
.gx-tab[aria-selected="true"] { background: var(--ss-card); color: var(--vp-c-text-1); box-shadow: 0 1px 2px var(--ss-shadow) }
.gx-tab:focus-visible { outline: 2px solid var(--vp-c-brand-1); outline-offset: 2px }

.gx-ask { display: flex; justify-content: flex-end; margin: 0 0 20px; padding-left: 15% }
.gx-ask span { padding: 12px 18px; border-radius: 20px 20px 6px 20px; background: var(--vp-c-bg-alt); color: var(--vp-c-text-1); font-size: 16px; line-height: 1.45 }
.gx-live { border-radius: 20px; box-shadow: 0 0 0 1px var(--vp-c-divider), 0 30px 60px -40px var(--ss-shadow) }

@media (max-width: 560px) {
  /* Two by two, so every tab shows. */
  .gx-bar { margin-bottom: 20px }
  .gx-tabs { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); width: 100%; border-radius: 16px }
  .gx-tab { padding: 0 12px; border-radius: 12px; font-size: 14px }
  .gx-ask { padding-left: 8%; margin-bottom: 14px }
  .gx-ask span { font-size: 15px; padding: 10px 14px }
  .gx-live { border-radius: 16px }
}
</style>
