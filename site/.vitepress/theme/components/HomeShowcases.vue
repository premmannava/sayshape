<script setup lang="ts">
/**
 * The landing page's example gallery: four saved answers to four different
 * questions (site/examples/home.ts), each drawn live by the engine in its own
 * look. Picking another starts its screen fresh; the spec is a click away.
 */
import { computed, nextTick, ref } from "vue";
import { showcases } from "../../../examples/home";
import { highlightSpec } from "../sayshape/highlight";
import LiveDemo from "./LiveDemo.vue";

const active = ref(0);
const specOpen = ref(false);
const note = ref("");
const tabs = ref<HTMLButtonElement[]>([]);
const current = computed(() => showcases[active.value]!);
const html = computed(() => highlightSpec(current.value.spec));

function pick(i: number) {
  if (i === active.value) return;
  active.value = i;
  specOpen.value = false;
  note.value = "";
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

function onAction(name: string) {
  note.value = `The screen sent “${name}” to the page. In your app, your code decides what that does.`;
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
      <LiveDemo class="gx-live" :spec="current.spec" :look="current.look" :label="`The answer to “${current.ask}”, drawn by SayShape`" @action="onAction" />
      <div class="gx-foot">
        <span class="gx-note" aria-live="polite">{{ note || `${current.spec.split("\n").length} lines of SayShape, with sample data. Every control works.` }}</span>
        <button type="button" class="gx-btn" :aria-expanded="specOpen" aria-controls="gx-spec" @click="specOpen = !specOpen">{{ specOpen ? "Hide the spec" : "Show the spec" }}</button>
      </div>
      <div v-if="specOpen" id="gx-spec" class="gx-spec" tabindex="0" role="region" aria-label="The spec behind this answer"><pre><code v-html="html"></code></pre></div>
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

.gx-foot { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 4px 16px; margin-top: 10px }
.gx-note { flex: 1 1 240px; font-size: 14px; line-height: 1.45; color: var(--vp-c-text-2) }
.gx-btn { min-height: 44px; margin: 0 -10px 0 auto; padding: 0 10px; border: 0; border-radius: 8px; background: none; color: var(--vp-c-text-1); font: 500 14px var(--vp-font-family-base); cursor: pointer }
.gx-btn:hover { color: var(--vp-c-brand-1) }
.gx-btn:focus-visible { outline: 2px solid var(--vp-c-brand-1); outline-offset: 0 }

.gx-spec { margin-top: 8px; max-height: 360px; overflow: auto; border-radius: 14px; background: var(--ss-code-bg) }
.gx-spec:focus-visible { outline: 2px solid var(--vp-c-brand-1); outline-offset: 2px }
.gx-spec pre { margin: 0; padding: 16px 18px; font: 12.5px/1.7 var(--vp-font-family-mono); color: var(--ss-code-ink); white-space: pre }
.gx-spec :deep(.tk-tag) { color: var(--ss-code-tag) }
.gx-spec :deep(.tk-kw) { color: var(--ss-code-kw) }
.gx-spec :deep(.tk-prop) { color: var(--ss-code-ink) }
.gx-spec :deep(.tk-str) { color: var(--ss-code-str) }
.gx-spec :deep(.tk-expr) { color: var(--ss-code-expr) }
.gx-spec :deep(.tk-com) { color: var(--ss-code-com) }

@media (max-width: 560px) {
  .gx-bar { margin: 0 calc(-1 * var(--ss-gutter)) 20px; padding: 0 var(--ss-gutter) }
  .gx-tab { padding: 0 14px; font-size: 14px }
  .gx-ask { padding-left: 8%; margin-bottom: 14px }
  .gx-ask span { font-size: 15px; padding: 10px 14px }
  .gx-live { border-radius: 16px }
}
</style>
