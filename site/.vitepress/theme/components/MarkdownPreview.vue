<script setup lang="ts">
/**
 * The Markdown preview page: Markdown on the left, the document on the right,
 * with its ```sayshape blocks drawn by the real engine. The two fill the window
 * under one thin bar, so there is little here but the document. Everything runs in the
 * browser: the text isn't sent or saved anywhere. Rendering and cleaning are in
 * ../sayshape/markdown.ts, the live blocks in ../sayshape/blocks.ts.
 */
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from "vue";
import trip from "../../../examples/documents/trip.md?raw";
import launch from "../../../examples/documents/launch.md?raw";
import report from "../../../examples/documents/report.md?raw";
import { Blocks } from "../sayshape/blocks";

const EXAMPLES = [
  { id: "trip", name: "Trip plan", text: trip },
  { id: "launch", name: "Launch plan", text: launch },
  { id: "report", name: "Monthly report", text: report },
];
/** Waits for a short pause in typing, so a long document isn't rendered on every key. */
const PAUSE = 120;
const MAX_FILE = 2_000_000;
/** Longer documents have no line numbers: each one is an element, and typing has to stay quick. */
const MAX_NUMBERED = 5000;

const text = ref(trip);
const editor = ref<HTMLTextAreaElement | null>(null);
const doc = ref<HTMLElement | null>(null);
const scroller = () => doc.value?.parentElement;
const file = ref<HTMLInputElement | null>(null);
const view = ref<"write" | "preview">("preview");
const panes = ref<HTMLElement | null>(null);
/** The editor's share of the width, in percent. The divider between the two moves it. */
const split = ref(50);
const ready = ref(false);
const problem = ref("");
const copied = ref(false);

/** The text's lines, each laid out unseen beside its number, so a number sits by the start of its line however it wraps. */
const lines = computed(() => {
  const all = text.value.split(/\r\n?|\n/);
  return all.length > MAX_NUMBERED ? [] : all;
});
const numbers = ref<HTMLElement | null>(null);
/** The editor's width without its scrollbar, which the numbers' lines have to wrap at too. */
const textWidth = ref(0);
const measure = () => { textWidth.value = editor.value?.clientWidth ?? 0; };
const followEditor = () => { if (numbers.value) numbers.value.style.transform = `translateY(${-(editor.value?.scrollTop ?? 0)}px)`; };
let resized: ResizeObserver | null = null;

/** Select a line of the text and bring it into view. */
async function goToLine(line: number) {
  view.value = "write"; // On a phone, one of the two shows at a time.
  await nextTick();
  measure();
  await nextTick();
  const box = editor.value;
  if (!box) return;
  const all = box.value.split("\n");
  const start = all.slice(0, line - 1).reduce((at, l) => at + l.length + 1, 0);
  box.focus({ preventScroll: true });
  box.setSelectionRange(start, start + (all[line - 1]?.length ?? 0));
  const row = numbers.value?.children[line - 1] as HTMLElement | undefined;
  if (row) box.scrollTop = row.offsetTop - box.clientHeight / 3;
}

const blocks = new Blocks((line) => void goToLine(line));
let render: typeof import("../sayshape/markdown").renderMarkdown | null = null;
let timer = 0;
let copiedTimer = 0;
let alive = true;

function draw() {
  if (!render || !doc.value) return;
  doc.value.replaceChildren(render(text.value));
  blocks.update(doc.value);
}

onMounted(async () => {
  resized = new ResizeObserver(measure);
  resized.observe(editor.value!);
  try {
    render = (await import("../sayshape/markdown")).renderMarkdown;
    if (!alive) return;
    ready.value = true;
    draw();
  } catch {
    problem.value = "The preview couldn't start. Reload the page to try again.";
  }
});
watch(lines, () => { measure(); followEditor(); }, { flush: "post" }); // A scrollbar can come or go.
watch(text, () => {
  clearTimeout(timer);
  timer = window.setTimeout(draw, PAUSE);
});
onBeforeUnmount(() => {
  alive = false;
  clearTimeout(timer);
  clearTimeout(copiedTimer);
  resized?.disconnect();
  blocks.destroy();
});

const isExample = (value: string) => EXAMPLES.some((e) => e.text === value);

/** Replace the text, asking first when that would lose something the visitor wrote. */
function open(next: string) {
  if (text.value.trim() && !isExample(text.value) && !window.confirm("Replace what's in the editor? It isn't saved anywhere.")) return;
  problem.value = "";
  text.value = next;
  scroller()?.scrollTo({ top: 0 });
  editor.value?.scrollTo({ top: 0 });
}

function openExample(event: Event) {
  const select = event.target as HTMLSelectElement;
  const example = EXAMPLES.find((e) => e.id === select.value);
  select.value = ""; // A menu, not a setting: it always reads "Examples".
  if (example) open(example.text);
}

const setSplit = (percent: number) => { split.value = Math.round(Math.min(80, Math.max(20, percent))); };
function drag(event: PointerEvent) {
  const box = panes.value?.getBoundingClientRect();
  if (box && (event.currentTarget as Element).hasPointerCapture(event.pointerId)) setSplit(((event.clientX - box.left) / box.width) * 100);
}

async function openFile(event: Event) {
  const input = event.target as HTMLInputElement;
  const chosen = input.files?.[0];
  input.value = "";
  if (!chosen) return;
  if (chosen.size > MAX_FILE) { problem.value = "That file is over 2 MB, which is too big to preview here."; return; }
  open(await chosen.text());
}

async function copy() {
  try {
    await navigator.clipboard.writeText(text.value);
    copied.value = true;
  } catch {
    problem.value = "Your browser didn't allow copying. Select the text and copy it instead.";
  }
  clearTimeout(copiedTimer);
  copiedTimer = window.setTimeout(() => { copied.value = false; }, 1800);
}

/** A link to a heading moves the document, not the page around it. */
function follow(event: MouseEvent) {
  const link = (event.target as Element).closest?.("a[href^='#']");
  if (!link || !doc.value) return;
  event.preventDefault();
  let wanted = link.getAttribute("href")!.slice(1);
  try { wanted = decodeURIComponent(wanted); } catch { /* not encoded: use it as written */ }
  const heading = [...doc.value.querySelectorAll<HTMLElement>("[data-slug]")].find((h) => h.dataset.slug === wanted.toLowerCase());
  const pane = scroller();
  if (heading && pane) pane.scrollTop += heading.getBoundingClientRect().top - pane.getBoundingClientRect().top - 16;
}
</script>

<template>
  <div class="md">
    <h1 class="md-hidden">Markdown preview</h1>
    <div class="md-bar">
      <div class="md-switch" role="group" aria-label="What to show">
        <button type="button" :aria-pressed="view === 'write'" @click="view = 'write'">Write</button>
        <button type="button" :aria-pressed="view === 'preview'" @click="view = 'preview'">Preview</button>
      </div>
      <select class="md-action" aria-label="Open an example" @change="openExample">
        <option value="" hidden selected>Examples</option>
        <option v-for="e in EXAMPLES" :key="e.id" :value="e.id">{{ e.name }}</option>
      </select>
      <button type="button" class="md-action" @click="file?.click()">Open</button>
      <button type="button" class="md-action md-copy" :disabled="!text" @click="copy">{{ copied ? "Copied" : "Copy" }}</button>
      <button type="button" class="md-action" :disabled="!text" @click="open('')">Clear</button>
      <p v-if="problem" class="md-problem" role="alert">{{ problem }}</p>
      <a class="md-action md-vscode" href="https://marketplace.visualstudio.com/items?itemName=premmannava.sayshape-markdown" target="_blank" rel="noopener">Use in VS Code</a>
      <input ref="file" type="file" accept=".md,.markdown,.txt,text/markdown,text/plain" hidden @change="openFile" />
    </div>

    <div ref="panes" class="md-panes" :class="view" :style="{ '--split': split + '%' }">
      <div class="md-source" :style="{ '--digits': lines.length ? Math.max(2, String(lines.length).length) : 0 }">
        <div v-if="lines.length" ref="numbers" class="md-numbers" aria-hidden="true" :style="{ width: textWidth + 'px' }">
          <div v-for="(line, i) in lines" :key="i" :data-n="i + 1">{{ line }}</div>
        </div>
        <textarea ref="editor" v-model="text" class="md-text" aria-label="Markdown" placeholder="Paste or write Markdown here. It stays in your browser." @scroll="followEditor" spellcheck="false" autocapitalize="off" autocomplete="off"></textarea>
      </div>
      <div
        class="md-divider" role="separator" aria-orientation="vertical" aria-label="Width of the editor" tabindex="0"
        :aria-valuenow="split" aria-valuemin="20" aria-valuemax="80"
        @pointerdown.prevent="($event.currentTarget as Element).setPointerCapture($event.pointerId)" @pointermove="drag" @dblclick="setSplit(50)"
        @keydown.left.prevent="setSplit(split - 5)" @keydown.right.prevent="setSplit(split + 5)"
      ></div>
      <section class="md-preview" aria-label="Preview">
        <p v-if="!ready && !problem" class="md-note">Loading the preview…</p>
        <!-- vp-raw: VitePress leaves links in here alone. -->
        <div ref="doc" class="md-doc vp-doc vp-raw" @click="follow"></div>
      </section>
    </div>
  </div>
</template>

<style scoped>
.md {
  --md-edge: 20px;
  display: flex;
  flex-direction: column;
  height: calc(100vh - var(--vp-nav-height, 64px));
  height: calc(100dvh - var(--vp-nav-height, 64px));
}
.md-hidden { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap }

/* One quiet row of words. */
.md-bar { flex: none; display: flex; align-items: center; gap: 22px; height: 36px; padding: 0 var(--md-edge); border-bottom: 1px solid var(--vp-c-divider) }
.md-action { flex: none; height: 30px; padding: 0; border: 0; background: none; font: 500 13.5px var(--vp-font-family-base); color: var(--vp-c-text-2); cursor: pointer; transition: color 0.15s }
.md-action:hover { color: var(--vp-c-text-1) }
.md-action[disabled] { opacity: 0.45; cursor: default }
/* As wide as its own word, not its longest option. */
select.md-action { appearance: none; width: 80px; padding-right: 16px; background: linear-gradient(45deg, transparent 50%, currentColor 50%) calc(100% - 5px) 55% / 4px 4px no-repeat, linear-gradient(-45deg, transparent 50%, currentColor 50%) calc(100% - 1px) 55% / 4px 4px no-repeat }
select.md-action option { background: var(--vp-c-bg-elv); color: var(--vp-c-text-1) }
.md-action:focus-visible, .md-switch button:focus-visible { outline: 2px solid var(--vp-c-brand-1); outline-offset: 3px; border-radius: 3px }
.md-problem { margin: 0; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 13px; color: var(--sayshape-bad) }
.md-vscode { margin-left: auto; line-height: 30px; text-decoration: none }
.md-switch { display: none }

.md-panes { flex: 1; min-height: 0; display: grid; grid-template-columns: var(--split) 1px minmax(0, 1fr) }
/* The numbers' lines and the editor's must wrap alike: everything that decides it is set on both. */
.md-source { --md-gutter: calc(var(--digits) * 1ch + 32px); position: relative; min-width: 0; min-height: 0; overflow: hidden; background: var(--vp-c-bg); font: 400 13.5px/1.7 var(--vp-font-family-mono) }
.md-text, .md-numbers { box-sizing: border-box; margin: 0; padding: 24px var(--md-edge) 24px var(--md-gutter); font: inherit; letter-spacing: normal; tab-size: 2; white-space: pre-wrap; overflow-wrap: break-word }
.md-text { position: relative; display: block; width: 100%; height: 100%; border: 0; outline: none; resize: none; background: none; color: var(--vp-c-text-1) }
.md-numbers { position: absolute; top: 0; left: 0; color: transparent; pointer-events: none; user-select: none }
.md-numbers > div { position: relative; min-height: 1.7em }
.md-numbers > div::before { content: attr(data-n); position: absolute; right: 100%; margin-right: 16px; color: var(--vp-c-text-3); opacity: 0.75 }
.md-text::placeholder { color: var(--vp-c-text-3) }
/* A hairline to look at, wide enough to grab. */
.md-divider { position: relative; z-index: 1; background: var(--vp-c-divider); cursor: col-resize; touch-action: none }
.md-divider::after { content: ""; position: absolute; inset: 0 -5px }
.md-divider:hover, .md-divider:active, .md-divider:focus-visible { background: var(--vp-c-brand-1); outline: 1px solid var(--vp-c-brand-1) }
.md-preview { min-width: 0; min-height: 0; overflow: auto; background: var(--ss-card) }
.md-note { padding: 24px 32px; font-size: 15px; color: var(--vp-c-text-2) }
.md-doc { max-width: 920px; margin: 0 auto; padding: 24px 32px 48px; overflow-wrap: break-word }

/* The document, at reading size rather than the docs' display size. */
.md-doc :deep(> :first-child) { margin-top: 0 }
.md-doc :deep(h1) { margin: 32px 0 12px; font-size: 32px; line-height: 1.15 }
.md-doc :deep(h2) { margin: 32px 0 12px; padding: 0; border: 0; font-size: 23px; line-height: 1.25 }
.md-doc :deep(h3) { margin: 24px 0 8px; font-size: 18px }
.md-doc :deep(p), .md-doc :deep(li) { font-size: 15.5px; line-height: 1.65 }
.md-doc :deep(p) { margin: 12px 0; color: var(--vp-c-text-1) }
.md-doc :deep(pre) { margin: 16px 0; padding: 14px 16px; overflow-x: auto; border: 1px solid var(--vp-c-divider); border-radius: 12px; background: var(--vp-c-bg-soft); font: 400 13px/1.6 var(--vp-font-family-mono) }
.md-doc :deep(pre code) { padding: 0; background: none; color: inherit; font: inherit }
.md-doc :deep(table) { display: block; overflow-x: auto }
.md-doc :deep(img) { display: inline-block; max-width: 100% }
.md-doc :deep(li.task) { list-style: none; margin-left: -1.25em }
.md-doc :deep(.md-sayshape) { margin: 16px 0 }
.md-doc :deep(.md-sayshape.drawn > pre) { display: none }
.md-doc :deep(.md-problems) { margin-top: 6px; font-size: 13.5px; color: var(--sayshape-warn) }
.md-doc :deep(.md-problems summary) { cursor: pointer }
.md-doc :deep(.md-problems button) { padding: 0; border: 0; background: none; font: 500 13.5px var(--vp-font-family-base); color: inherit; text-decoration: underline; text-underline-offset: 3px; cursor: pointer }

@media (max-width: 860px) {
  .md { --md-edge: 16px }
  .md-bar { gap: 16px }
  .md-copy, .md-vscode { display: none } /* No room, and a phone copies from the editor itself. */
  .md-switch { display: flex; gap: 14px }
  .md-switch button { height: 34px; padding: 0; border: 0; background: none; font: 500 13.5px var(--vp-font-family-base); color: var(--vp-c-text-3); cursor: pointer }
  .md-switch button[aria-pressed="true"] { color: var(--vp-c-text-1); box-shadow: inset 0 -2px var(--ss-orange) }
  .md-panes { grid-template-columns: minmax(0, 1fr) }
  .md-divider, .md-panes.preview .md-source, .md-panes.write .md-preview { display: none }
  /* 16px keeps phones from zooming the page in when the editor is tapped. */
  .md-source { --md-gutter: calc(var(--digits) * 1ch + 18px); font-size: 16px }
  .md-text, .md-numbers { padding: 16px 16px 16px var(--md-gutter) }
  .md-numbers > div::before { margin-right: 10px }
  .md-doc { padding: 16px 16px 32px }
}
</style>
