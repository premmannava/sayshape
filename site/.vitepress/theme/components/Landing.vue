<script setup lang="ts">
/**
 * The landing page: a live answer drawing itself, the one install command, a
 * small gallery of example answers, the few lines a developer needs, and the
 * install command again. Every screen is the real engine drawing a saved spec
 * (site/examples/home.ts, checked by test/home.test.ts); no model runs here.
 *
 * Claims are kept to what's true today. `npx -y sayshape-mcp install`
 * (mcp/src/install.ts) finds the AI apps on the computer and adds the server
 * to each. Claude on the web and ChatGPT use SayShape's public server
 * (PUBLIC_MCP, deploy/cloud-run/Dockerfile; docs/integration/mcp has it too).
 * The engine, not the MCP server, is the part with no dependencies.
 */
import { onBeforeUnmount, onMounted, ref } from "vue";
import { withBase } from "vitepress";
import { prefersReducedMotion } from "../sayshape/runtime";
import { FAQ } from "../../faq";
import HomeHero from "./HomeHero.vue";
import HomeShowcases from "./HomeShowcases.vue";

const href = (p: string) => withBase(p);
const INSTALL = "npx -y sayshape-mcp install";
const LIB = "npm install sayshape";
const PUBLIC_MCP = "https://mcp.sayshape.workers.dev/mcp";
const ownApp = `import { SayShape, coreComponents } from "sayshape";

const ui = new SayShape(canvas, { components: coreComponents });

ui.beginStream();
for await (const text of modelStream) ui.push(text);
ui.endStream();

ui.on("action", ({ name, value }) => yourApp.handle(name, value));`;

const copied = ref("");
let copiedTimer = 0;
async function copy(id: string, text: string) {
  try {
    await navigator.clipboard.writeText(text);
    copied.value = id;
  } catch {
    copied.value = "";
  }
  clearTimeout(copiedTimer);
  copiedTimer = window.setTimeout(() => { copied.value = ""; }, 1800);
}
onBeforeUnmount(() => clearTimeout(copiedTimer));

// Scroll reveals: each .reveal fades up once, the first time it comes into view.
// Hidden only once this script runs (the .reveals class), so without JavaScript
// or with reduced motion everything simply shows.
const home = ref<HTMLElement | null>(null);
let revealer: IntersectionObserver | null = null;
onMounted(() => {
  const el = home.value;
  if (!el || prefersReducedMotion() || typeof IntersectionObserver === "undefined") return;
  revealer = new IntersectionObserver((entries) => {
    for (const e of entries) {
      if (!e.isIntersecting) continue;
      e.target.classList.add("in");
      revealer?.unobserve(e.target);
    }
  }, { rootMargin: "0px 0px -10% 0px" });
  el.querySelectorAll(".reveal").forEach((r) => revealer!.observe(r));
  el.classList.add("reveals");
});
onBeforeUnmount(() => revealer?.disconnect());
</script>

<template>
  <div ref="home" class="home">
    <section class="hero" aria-labelledby="hero-title">
      <div class="hero-text">
        <h1 id="hero-title">Let your AI show, not&nbsp;tell.</h1>
        <p class="lede">Some answers are easier to see than to read. SayShape lets your AI show you.</p>
        <div class="install">
          <div class="cmd" role="group" aria-label="Install command" aria-describedby="install-note">
            <span class="prompt" aria-hidden="true">$</span><code>{{ INSTALL }}</code>
            <button type="button" class="cmd-copy" :aria-label="copied === 'hero' ? 'Copied' : 'Copy the install command'" @click="copy('hero', INSTALL)">{{ copied === "hero" ? "Copied" : "Copy" }}</button>
          </div>
          <p id="install-note" class="note">Finds Claude, Cursor, VS Code, Claude Code and Codex on your computer and sets them up. Needs Node.js 20+.</p>
          <p class="quiet">On Claude on the web or ChatGPT, add <code class="addr">{{ PUBLIC_MCP }}</code> as a custom connector. <a :href="href('/docs/integration/mcp')">Setup for every app</a></p>
          <a class="try" :href="href('/chat')">Try it now</a>
        </div>
      </div>
      <HomeHero class="hero-demo" />
    </section>

    <section class="why" aria-label="Why SayShape">
      <ul class="cards">
        <li class="card reveal" style="--i: 0">
          <h2>Answers you can use</h2>
          <p>Slide, tap and change things, and the answer updates without asking again.</p>
        </li>
        <li class="card reveal" style="--i: 1">
          <h2>Free and open</h2>
          <p>No new account or API key. Your AI does the writing. MIT licensed.</p>
        </li>
        <li class="card reveal" style="--i: 2">
          <h2>Safe by design</h2>
          <p>An answer can only describe a screen. It can never run code on your computer.</p>
        </li>
        <li class="card reveal" style="--i: 3">
          <h2>Nothing stored</h2>
          <p>No accounts, no cookies, no tracking. SayShape keeps nothing you send. <a :href="href('/privacy')">Privacy</a></p>
        </li>
      </ul>
    </section>

    <section class="section" aria-labelledby="examples-title">
      <div class="section-head reveal">
        <h2 id="examples-title">What your AI could show you.</h2>
      </div>
      <HomeShowcases />
    </section>

    <section class="section dev" aria-labelledby="dev-title">
      <div class="dev-text reveal">
        <h2 id="dev-title">Build it into your own app.</h2>
        <p>The engine is one npm package with no dependencies. Pass it your model’s stream and it draws each line as it arrives, then hands your code the actions people take. A spec can’t run code, so a model can’t either.</p>
        <p><a class="more" :href="href('/docs/integration/embedding')">Read the embedding guide</a></p>
      </div>
      <div class="code reveal" style="--i: 1">
        <div class="code-row">
          <pre tabindex="0" role="region" aria-label="Install the engine"><code>{{ LIB }}</code></pre>
          <button type="button" class="cmd-copy" :aria-label="copied === 'lib' ? 'Copied' : 'Copy the npm command'" @click="copy('lib', LIB)">{{ copied === "lib" ? "Copied" : "Copy" }}</button>
        </div>
        <div class="code-row snippet">
          <pre tabindex="0" role="region" aria-label="Code to stream a model's answer into SayShape"><code>{{ ownApp }}</code></pre>
          <button type="button" class="cmd-copy" :aria-label="copied === 'app' ? 'Copied' : 'Copy the code'" @click="copy('app', ownApp)">{{ copied === "app" ? "Copied" : "Copy" }}</button>
        </div>
      </div>
    </section>

    <section class="section faq" aria-labelledby="faq-title">
      <h2 id="faq-title" class="reveal">Questions</h2>
      <div class="faq-list reveal" style="--i: 1">
        <details v-for="item in FAQ" :key="item.q" class="faq-item">
          <summary>{{ item.q }}</summary>
          <p>{{ item.a }}</p>
        </details>
      </div>
    </section>

    <section class="section closing" aria-labelledby="close-title">
      <h2 id="close-title" class="reveal">Give your AI a way to show you.</h2>
      <div class="cmd reveal" style="--i: 1" role="group" aria-labelledby="close-title">
        <span class="prompt" aria-hidden="true">$</span><code>{{ INSTALL }}</code>
        <button type="button" class="cmd-copy" :aria-label="copied === 'close' ? 'Copied' : 'Copy the install command'" @click="copy('close', INSTALL)">{{ copied === "close" ? "Copied" : "Copy" }}</button>
      </div>
    </section>
  </div>
</template>

<style scoped>
.home { max-width: var(--ss-content); margin: 0 auto; padding: 0 var(--ss-gutter) clamp(72px, 9vw, 128px); overflow-x: clip }

h1, h2 { margin: 0; font-family: var(--vp-font-family-base); font-weight: 600; color: var(--vp-c-text-1); text-wrap: balance }
h1 { font-size: clamp(44px, 5.4vw, 72px); line-height: 1.02; letter-spacing: -0.035em }
h2 { font-size: clamp(30px, 3.4vw, 44px); line-height: 1.08; letter-spacing: -0.025em }
a { color: var(--vp-c-brand-1); font-weight: 500; text-decoration: underline; text-decoration-color: color-mix(in srgb, currentColor 35%, transparent); text-underline-offset: 3px }
a:hover { text-decoration-color: currentColor }
a:focus-visible { outline: 2px solid var(--vp-c-brand-1); outline-offset: 2px; border-radius: 3px }

/* Hero: the words on the left, the answer drawing itself on the right. */
.hero { display: grid; grid-template-columns: minmax(0, 5fr) minmax(0, 7fr); gap: clamp(40px, 5vw, 80px); align-items: start; padding-top: clamp(40px, 6vw, 96px) }
.hero-text { position: sticky; top: calc(var(--vp-nav-height, 64px) + 48px); padding-top: 8px }
.lede { margin: 24px 0 0; max-width: 34ch; font-size: clamp(18px, 1.5vw, 21px); line-height: 1.5; color: var(--vp-c-text-2) }
.install { margin-top: 40px }
.note { margin: 10px 0 0; font-size: 13px; line-height: 1.5; color: var(--vp-c-text-2) }
.quiet { margin: 14px 0 0; font-size: 14px; line-height: 1.55; color: var(--vp-c-text-2) }
.try { display: inline-flex; align-items: center; min-height: 48px; margin-top: 28px; padding: 0 26px; border-radius: 10px; background: #0066cc; color: #fff; font-size: 16px; font-weight: 600; text-decoration: none }
/* The light theme's blue in both modes: dark mode's lighter brand blue is under 4.5:1 behind white text. */
.try:hover { background: #0055b3 }
.try:focus-visible { outline-offset: 3px }.addr { padding: 0; background: none; font: 13px var(--vp-font-family-mono); color: var(--vp-c-text-1); overflow-wrap: anywhere }

.cmd { display: flex; align-items: center; gap: 12px; max-width: 460px; min-height: 56px; padding: 6px 6px 6px 20px; border-radius: 12px; background: var(--ss-code-bg) }
/* The prompt is drawn, not part of the text, so selecting or copying the command leaves it out. */
.prompt { flex: none; margin-right: -4px; font: 15px/1.6 var(--vp-font-family-mono); color: var(--ss-code-com); user-select: none }
.cmd code { flex: 1 1 auto; min-width: 0; overflow-x: auto; white-space: pre; padding: 0; background: none; font: 15px/1.6 var(--vp-font-family-mono); color: var(--ss-code-ink) }
.cmd-copy { flex: none; min-width: 72px; min-height: 44px; padding: 0 14px; border: 0; border-radius: 8px; background: rgba(255, 255, 255, 0.1); color: var(--ss-code-ink); font: 500 14px var(--vp-font-family-base); cursor: pointer }
.cmd-copy:hover { background: rgba(255, 255, 255, 0.18) }
.cmd-copy:focus-visible { outline: 2px solid #9fc5ff; outline-offset: 2px }

/* Sections */
.why { padding-top: clamp(72px, 9vw, 128px) }
.cards { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 16px; margin: 0; padding: 0; list-style: none }
.card { padding: 24px; border: 1px solid var(--vp-c-divider); border-radius: 14px; background: var(--vp-c-bg-soft) }
.card h2 { margin: 0; font-size: 17px; line-height: 1.3; letter-spacing: -0.01em }
.card p { margin: 8px 0 0; font-size: 15px; line-height: 1.55; color: var(--vp-c-text-2) }
.section { padding-top: clamp(96px, 12vw, 168px) }
.section-head { display: grid; grid-template-columns: minmax(0, 5fr) minmax(0, 7fr); gap: 16px clamp(40px, 5vw, 80px); align-items: end; margin-bottom: 40px }
.section-head p, .dev-text p { margin: 0; max-width: 52ch; font-size: 17px; line-height: 1.6; color: var(--vp-c-text-2) }

.dev { display: grid; grid-template-columns: minmax(0, 5fr) minmax(0, 7fr); gap: 32px clamp(40px, 5vw, 80px); align-items: start }
.dev-text h2 { margin-bottom: 20px }
.dev-text p + p { margin-top: 16px }
.code { display: flex; flex-direction: column; gap: 1px; border-radius: 16px; overflow: hidden; background: rgba(255, 255, 255, 0.08) }
.code-row { position: relative; background: var(--ss-code-bg) }
.code-row pre { margin: 0; padding: 18px 96px 18px 22px; overflow-x: auto; font: 14px/1.75 var(--vp-font-family-mono); color: var(--ss-code-ink); white-space: pre }
.code-row.snippet pre { padding-top: 22px; padding-bottom: 22px; font-size: 13.5px }
.code-row pre:focus-visible { outline: 2px solid #9fc5ff; outline-offset: -2px }
.code-row code { padding: 0; background: none; font: inherit; color: inherit }
.code-row .cmd-copy { position: absolute; top: 8px; right: 8px }

.faq { display: grid; grid-template-columns: minmax(0, 5fr) minmax(0, 7fr); gap: 16px clamp(40px, 5vw, 80px); align-items: start }
.faq h2 { margin: 0 }
.faq-item { border-bottom: 1px solid var(--vp-c-divider) }
.faq-item:first-child { border-top: 1px solid var(--vp-c-divider) }
.faq-item summary { display: flex; justify-content: space-between; align-items: center; gap: 16px; padding: 20px 0; font-size: 17px; font-weight: 600; cursor: pointer; list-style: none }
.faq-item summary::-webkit-details-marker { display: none }
.faq-item summary::after { content: "+"; flex: none; font-size: 22px; font-weight: 400; color: var(--vp-c-text-2); transition: transform 0.2s }
.faq-item[open] summary::after { transform: rotate(45deg) }
.faq-item summary:focus-visible { outline: 2px solid var(--vp-c-brand-1); outline-offset: 4px; border-radius: 4px }
.faq-item p { margin: 0 0 20px; max-width: 62ch; font-size: 16px; line-height: 1.6; color: var(--vp-c-text-2) }
.closing { display: flex; flex-direction: column; align-items: flex-start }
.closing h2 { margin-bottom: 28px; font-size: clamp(34px, 4.4vw, 56px); letter-spacing: -0.03em }
.closing .cmd { width: 100% }

/* In dark mode the code panels would sink into the page: lift them a step. */
:global(.dark) .cmd, :global(.dark) .code-row { background: var(--vp-c-bg-elv); box-shadow: inset 0 0 0 1px var(--vp-c-divider) }
:global(.dark) .code { background: var(--vp-c-divider) }

@media (max-width: 960px) {
  .hero, .section-head, .dev, .faq { grid-template-columns: minmax(0, 1fr) }
  .hero-text { position: static }
  .lede { max-width: 40ch }
  .hero-demo { margin-top: 8px }
  .cards { grid-template-columns: repeat(2, minmax(0, 1fr)) }
}
@media (max-width: 560px) {
  /* The live answer starts within the first screen on a phone. */
  .hero { padding-top: 20px; gap: 32px }
  h1 { font-size: 40px }
  .lede { margin-top: 16px; font-size: 17px }
  .install { margin-top: 24px }
  .quiet { margin-top: 10px; font-size: 13px }
  .section-head { margin-bottom: 28px }
  .cards { grid-template-columns: minmax(0, 1fr); gap: 12px }
  .card { padding: 20px }
  .section-head p, .dev-text p { font-size: 16px }
  .cmd { padding-left: 16px; gap: 8px }
  .cmd code, .prompt { font-size: 14px }
  .code-row pre { padding: 16px 16px 16px 16px }
  .code-row:first-child pre { padding-right: 96px }
  .code-row.snippet pre { padding-top: 60px; font-size: 12.5px }
}

/* Load-in: the hero's text arrives in order. */
@keyframes rise { from { opacity: 0; transform: translateY(14px) } to { opacity: 1; transform: none } }
.hero-text > *, .install > * { animation: rise 0.6s cubic-bezier(0.2, 0.7, 0.2, 1) both }
.hero-text > :nth-child(2) { animation-delay: 0.08s }
.install > :nth-child(1) { animation-delay: 0.16s }
.install > :nth-child(2) { animation-delay: 0.22s }
.install > :nth-child(3) { animation-delay: 0.28s }
.install > :nth-child(4) { animation-delay: 0.34s }
.hero-text > .install { animation: none }
/* Scroll reveals (see the script): hidden until seen, then they rise in, cards one after another. */
.reveals .reveal { opacity: 0; transform: translateY(18px); transition: opacity 0.6s ease, transform 0.6s cubic-bezier(0.2, 0.7, 0.2, 1); transition-delay: calc(var(--i, 0) * 80ms) }
.reveals .reveal.in { opacity: 1; transform: none }
@media (prefers-reduced-motion: reduce) {
  .hero-text > *, .install > * { animation: none }
}
</style>
