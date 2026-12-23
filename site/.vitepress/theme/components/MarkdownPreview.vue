<script setup lang="ts">
/**
 * The Markdown preview page: Markdown on the left, the document on the right,
 * with its ```sayshape blocks drawn by the real engine. Everything runs in the
 * browser: the text isn't sent or saved anywhere. Rendering and cleaning are in
 * ../sayshape/markdown.ts, the live blocks in ../sayshape/blocks.ts.
 */
import { onBeforeUnmount, onMounted, ref, watch } from "vue";
import trip from "../../../examples/documents/trip.md?raw";
import launch from "../../../examples/documents/launch.md?raw";
import report from "../../../examples/documents/report.md?raw";
import { Blocks } from "../sayshape/blocks";

const EXAMPLES = [
  { id: "trip", name: "Trip plan", text: trip },
  { id: "launch", name: "Launch plan", text: launch },
  { id: "report", name: "Monthly report", text: report },
];
const PROMPT = `Write [a trip plan] as one Markdown file.

Where the reader would want to change, tick, move or compare something, add a working block: a code fence marked sayshape. Read https://sayshape.dev/llms-full.txt first for how to write one. Write everything else as ordinary Markdown.

Say the main point in a sentence above each block, and use only real numbers.`;
/** Waits for a short pause in typing, so a long document isn't rendered on every key. */
const PAUSE = 120;
const MAX_FILE = 2_000_000;

const text = ref(trip);
const editor = ref<HTMLTextAreaElement | null>(null);
const doc = ref<HTMLElement | null>(null);
const file = ref<HTMLInputElement | null>(null);
const view = ref<"write" | "preview">("preview");
const ready = ref(false);
const problem = ref("");
const copied = ref("");

const blocks = new Blocks();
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
  try {
    render = (await import("../sayshape/markdown")).renderMarkdown;
    if (!alive) return;
    ready.value = true;
    draw();
  } catch {
    problem.value = "The preview couldn't start. Reload the page to try again.";
  }
});
watch(text, () => {
  clearTimeout(timer);
  timer = window.setTimeout(draw, PAUSE);
});
onBeforeUnmount(() => {
  alive = false;
  clearTimeout(timer);
  clearTimeout(copiedTimer);
  blocks.destroy();
});

const isExample = (value: string) => EXAMPLES.some((e) => e.text === value);

/** Replace the text, asking first when that would lose something the visitor wrote. */
function open(next: string) {
  if (text.value.trim() && !isExample(text.value) && !window.confirm("Replace what's in the editor? It isn't saved anywhere.")) return;
  problem.value = "";
  text.value = next;
  doc.value?.scrollTo({ top: 0 });
  editor.value?.scrollTo({ top: 0 });
}

async function openFile(event: Event) {
  const input = event.target as HTMLInputElement;
  const chosen = input.files?.[0];
  input.value = "";
  if (!chosen) return;
  if (chosen.size > MAX_FILE) { problem.value = "That file is over 2 MB, which is too big to preview here."; return; }
  open(await chosen.text());
}

async function copy(id: string, value: string) {
  try {
    await navigator.clipboard.writeText(value);
    copied.value = id;
  } catch {
    problem.value = "Your browser didn't allow copying. Select the text and copy it instead.";
  }
  clearTimeout(copiedTimer);
  copiedTimer = window.setTimeout(() => { copied.value = ""; }, 1800);
}

/** A link to a heading moves the document, not the page around it. */
function follow(event: MouseEvent) {
  const link = (event.target as Element).closest?.("a[href^='#']");
  if (!link || !doc.value) return;
  event.preventDefault();
  let wanted = link.getAttribute("href")!.slice(1);
  try { wanted = decodeURIComponent(wanted); } catch { /* not encoded: use it as written */ }
  const heading = [...doc.value.querySelectorAll<HTMLElement>("[data-slug]")].find((h) => h.dataset.slug === wanted.toLowerCase());
  if (heading) doc.value.scrollTop += heading.getBoundingClientRect().top - doc.value.getBoundingClientRect().top - 16;
}
</script>

<template>
  <div class="md">
    <header class="md-head">
      <div class="md-title">
        <h1>Markdown <em>preview</em></h1>
        <p>Paste a Markdown file. Blocks marked <code>sayshape</code> become charts, calculators and boards you can use. Your text stays in your browser.</p>
      </div>
      <div class="md-prompt">
        <p>Let your AI write the file:</p>
        <button type="button" class="sayshape-btn quiet small" @click="copy('prompt', PROMPT)">{{ copied === "prompt" ? "Copied" : "Copy a prompt" }}</button>
      </div>
    </header>

    <div class="md-bar">
      <div class="md-group" role="group" aria-label="Example documents">
        <button v-for="e in EXAMPLES" :key="e.id" type="button" class="md-chip" :aria-pressed="text === e.text" @click="open(e.text)">{{ e.name }}</button>
      </div>
      <div class="md-group">
        <button type="button" class="sayshape-btn-text" @click="file?.click()">Open a file</button>
        <button type="button" class="sayshape-btn-text" :disabled="!text" @click="copy('text', text)">{{ copied === "text" ? "Copied" : "Copy" }}</button>
        <button type="button" class="sayshape-btn-text" :disabled="!text" @click="open('')">Clear</button>
        <input ref="file" type="file" accept=".md,.markdown,.txt,text/markdown,text/plain" hidden @change="openFile" />
      </div>
      <div class="md-group md-switch" role="group" aria-label="What to show">
        <button type="button" class="md-chip" :aria-pressed="view === 'write'" @click="view = 'write'">Write</button>
        <button type="button" class="md-chip" :aria-pressed="view === 'preview'" @click="view = 'preview'">Preview</button>
      </div>
    </div>
    <p v-if="problem" class="md-problem" role="alert">{{ problem }}</p>

    <div class="md-panes" :class="view">
      <textarea ref="editor" v-model="text" class="md-text" aria-label="Markdown" placeholder="Paste or write Markdown here" spellcheck="false" autocapitalize="off" autocomplete="off"></textarea>
      <section class="md-preview" aria-label="Preview">
        <p v-if="!ready && !problem" class="md-note">Loading the preview…</p>
        <p v-else-if="ready && !text.trim()" class="md-note">Your document shows here as you write.</p>
        <!-- vp-raw: VitePress leaves links in here alone. -->
        <div ref="doc" class="md-doc vp-doc vp-raw" @click="follow"></div>
      </section>
    </div>
  </div>
</template>

<style scoped>
.md {
  display: flex;
  flex-direction: column;
  width: 100%;
  max-width: var(--ss-content);
  height: calc(100vh - var(--vp-nav-height, 64px));
  height: calc(100dvh - var(--vp-nav-height, 64px));
  min-height: 560px;
  margin: 0 auto;
  padding: 24px var(--ss-gutter);
}
.md-head { display: flex; flex-wrap: wrap; align-items: flex-end; justify-content: space-between; gap: 12px 32px }
.md-title { flex: 1 1 420px }
.md-title h1 { margin: 0; font: 600 clamp(26px, 2.6vw, 34px)/1.1 var(--sayshape-display); letter-spacing: -0.02em }
.md-title h1 em { font-style: italic; color: var(--ss-coral) }
.md-title p { margin: 6px 0 0; max-width: 72ch; font-size: 14.5px; line-height: 1.5; color: var(--vp-c-text-2) }
.md-title code { padding: 2px 5px; border-radius: 5px; background: var(--vp-code-bg); color: var(--vp-code-color); font: 500 13px var(--vp-font-family-mono) }
.md-prompt { display: flex; align-items: center; gap: 12px }
.md-prompt p { font-size: 14px; color: var(--vp-c-text-2) }

.md-bar { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 10px 20px; padding: 16px 0 12px }
.md-group { display: flex; flex-wrap: wrap; align-items: center; gap: 8px }
.md-group .sayshape-btn-text { min-height: 34px; padding: 0 6px }
.md-chip { min-height: 34px; padding: 0 14px; border: 1.5px solid var(--vp-c-divider); border-radius: 999px; background: none; font: 600 13px var(--vp-font-family-base); color: var(--vp-c-text-2); cursor: pointer }
.md-chip[aria-pressed="true"] { border-color: var(--vp-c-text-1); background: var(--vp-c-text-1); color: var(--vp-c-bg) }
.md-chip:focus-visible, .md-group .sayshape-btn-text:focus-visible, .md-prompt .sayshape-btn:focus-visible { outline: 2px solid var(--vp-c-brand-1); outline-offset: 2px }
.md-switch { display: none }
.md-problem { margin: 0 0 12px; font-size: 14px; color: var(--sayshape-bad) }

.md-panes { flex: 1; min-height: 0; display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: 16px }
.md-text, .md-preview { min-width: 0; min-height: 0; border: 1px solid var(--vp-c-border); border-radius: 14px; background: var(--ss-card) }
.md-text { width: 100%; height: 100%; padding: 20px; resize: none; font: 400 13.5px/1.7 var(--vp-font-family-mono); color: var(--vp-c-text-1); tab-size: 2 }
.md-text:focus { outline: none; border-color: var(--vp-c-brand-1); box-shadow: 0 0 0 1px var(--vp-c-brand-1) }
.md-text::placeholder { color: var(--vp-c-text-3) }
.md-preview { position: relative; overflow: hidden; display: flex; flex-direction: column }
.md-note { padding: 24px 28px; font-size: 15px; color: var(--vp-c-text-2) }
.md-doc { flex: 1; min-height: 0; overflow: auto; padding: 24px 28px 40px; overflow-wrap: break-word }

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

@media (max-width: 860px) {
  .md { padding-top: 18px }
  .md-switch { display: flex }
  .md-panes { grid-template-columns: minmax(0, 1fr) }
  .md-panes.preview .md-text, .md-panes.write .md-preview { display: none }
  /* 16px keeps phones from zooming the page in when the editor is tapped. */
  .md-text { padding: 16px; font-size: 16px }
  .md-doc { padding: 18px 16px 32px }
}
</style>
