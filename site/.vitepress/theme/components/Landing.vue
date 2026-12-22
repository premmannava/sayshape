<script setup lang="ts">
/**
 * The landing page: a live answer drawing itself in a chat window, a small
 * gallery of example answers with what SayShape draws in words, how it works
 * in three steps, why it's safe and free, how to install it, the few lines a developer needs, questions, and
 * a closing call to action. Every screen is the real engine drawing a saved
 * spec (site/examples/home.ts, checked by test/home.test.ts); no model runs here.
 *
 * Claims are kept to what's true today. `npx -y sayshape-mcp install`
 * (mcp/src/install.ts) finds the AI apps on the computer and adds the server
 * to each. Claude on the web, ChatGPT and Slack use SayShape's public server
 * (PUBLIC_MCP, deploy/cloud-run/Dockerfile; docs/integration/mcp has it too);
 * "Add to Slack" opens Slack with the app's settings filled in (.vitepress/slack.ts).
 * The engine, not the MCP server, is the part with no dependencies.
 */
import { onBeforeUnmount, onMounted, ref } from "vue";
import { withBase } from "vitepress";
import { prefersReducedMotion } from "../sayshape/runtime";
import { highlightSpec } from "../sayshape/highlight";
import { FAQ } from "../../faq";
import { ADD_TO_SLACK, PUBLIC_MCP } from "../../slack";
import { howSpec } from "../../../examples/home";
import HomeHero from "./HomeHero.vue";
import HomeShowcases from "./HomeShowcases.vue";

const href = (p: string) => withBase(p);
const REPO = "https://github.com/premmannava/sayshape";
const INSTALL = "npx -y sayshape-mcp install";
const LIB = "npm install sayshape";
const APPS = ["Claude", "ChatGPT", "Slack", "Claude Code", "Cursor", "VS Code", "Codex"];
// What SayShape draws, in words: the demos are canvases, which search engines and AI assistants can't read.
const DRAWS = [
  { what: "Charts", list: "Bar, line, area, stacked, pie, donut, scatter, funnel, waterfall, bullet, heatmap, treemap and Sankey" },
  { what: "Dashboards", list: "Key numbers, charts and tables on one screen, with filters that update them all" },
  { what: "Forms", list: "Booking forms, calculators, sliders, date pickers and checklists" },
  { what: "Diagrams and plans", list: "Flow diagrams, org charts, boards, schedules and timelines" },
];
const FRAMEWORKS = [
  { name: "React", page: "/docs/integration/react.html" },
  { name: "Vue", page: "/docs/integration/vue.html" },
  { name: "Svelte", page: "/docs/integration/svelte.html" },
  { name: "Angular", page: "/docs/integration/angular.html" },
  { name: "JavaScript", page: "/docs/integration/embedding.html" },
];
const ownApp = `import { SayShape, coreComponents } from "sayshape";

const ui = new SayShape(canvas, { components: coreComponents });

ui.beginStream();
for await (const text of modelStream) ui.push(text);
ui.endStream();

ui.on("action", ({ name, value }) => yourApp.handle(name, value));`;

// The middle step of "How it works": what a model writes, in SayShape's own syntax.
const sampleHtml = highlightSpec(howSpec);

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
    <!-- Hero -->
    <section class="hero" aria-labelledby="hero-title">
      <div class="hero-text">
        <p class="slogan">Let your AI <em>show</em>, not&nbsp;tell.</p>
        <h1 id="hero-title">Generative&nbsp;UI for your AI&nbsp;chatbot</h1>
        <p class="lede">SayShape is a free, open-source library. Your AI answers with live charts, dashboards, forms and tables, drawn right inside the chat as it writes them.</p>
        <div class="actions">
          <a class="btn primary" :href="href('/chat.html')">Try it live <span aria-hidden="true">→</span></a>
          <a class="btn secondary" href="#install">Install</a>
        </div>
        <div class="cmd small" role="group" aria-label="Install command">
          <span class="prompt" aria-hidden="true">$</span><code>{{ INSTALL }}</code>
          <button type="button" class="cmd-copy" :aria-label="copied === 'hero' ? 'Copied' : 'Copy the install command'" @click="copy('hero', INSTALL)">{{ copied === "hero" ? "Copied" : "Copy" }}</button>
        </div>
      </div>
      <div class="hero-stage">
        <HomeHero class="hero-demo" />
      </div>
    </section>

    <!-- Works with -->
    <section class="works reveal" aria-label="Works with">
      <p class="works-label">Works with the AI apps you already use</p>
      <ul class="works-list">
        <li v-for="a in APPS" :key="a">{{ a }}</li>
      </ul>
    </section>

    <!-- Examples -->
    <section class="section" aria-labelledby="examples-title">
      <div class="head reveal">
        <p class="eyebrow">Examples</p>
        <h2 id="examples-title">Charts, dashboards, forms and more</h2>
        <p class="sub">Each answer below is a few dozen lines a model wrote and SayShape drew. Pick one and try it.</p>
      </div>
      <HomeShowcases class="reveal" />
      <dl class="draws reveal">
        <div v-for="d in DRAWS" :key="d.what">
          <dt>{{ d.what }}</dt>
          <dd>{{ d.list }}</dd>
        </div>
      </dl>
      <p class="after reveal"><a class="more" :href="href('/docs/integration/charts-in-a-chatbot.html')">How to show charts in an AI chatbot →</a></p>
    </section>

    <!-- How it works -->
    <section class="section" aria-labelledby="how-title">
      <div class="head reveal">
        <p class="eyebrow">How it works</p>
        <h2 id="how-title">How your AI draws a screen in the chat</h2>
      </div>
      <ol class="steps">
        <li class="step reveal" style="--i: 0">
          <span class="num" aria-hidden="true">01</span>
          <h3>You ask</h3>
          <p>Ask your AI something whose answer is easier to see than to read: a budget, a comparison, a plan.</p>
          <div class="step-art ask"><span>Plan water for a two-day hike for three of us.</span></div>
        </li>
        <li class="step reveal" style="--i: 1">
          <span class="num" aria-hidden="true">02</span>
          <h3>The model writes a few lines</h3>
          <p>Instead of paragraphs, it writes a short spec: one element per line, no code, no colors.</p>
          <pre class="step-art spec" aria-label="A short SayShape spec"><code v-html="sampleHtml"></code></pre>
        </li>
        <li class="step reveal" style="--i: 2">
          <span class="num" aria-hidden="true">03</span>
          <h3>SayShape draws it, live</h3>
          <p>Each line appears as it streams in. Tap, slide and change things; the screen works out the rest.</p>
          <div class="step-art mini" aria-hidden="true">
            <strong>Yosemite weekend</strong>
            <div class="mini-stats"><span><small>Days</small>2</span><span><small>Water (L)</small>18</span></div>
            <i>Add day</i>
          </div>
        </li>
      </ol>
    </section>

    <!-- Why -->
    <section class="section why" aria-labelledby="why-title">
      <div class="head reveal">
        <p class="eyebrow">Why SayShape</p>
        <h2 id="why-title">Free, open source and safe by design</h2>
      </div>
      <ul class="features">
        <li class="feature reveal" style="--i: 0">
          <h3>Answers you can use</h3>
          <p>Slide, tap and change things, and the answer updates without asking again.</p>
        </li>
        <li class="feature reveal" style="--i: 1">
          <h3>Safe by design</h3>
          <p>An answer can only describe a screen. It can never run code on your computer.</p>
        </li>
        <li class="feature reveal" style="--i: 2">
          <h3>Free and open</h3>
          <p>No new account or API key. Your AI does the writing. MIT licensed.</p>
        </li>
        <li class="feature reveal" style="--i: 3">
          <h3>Nothing stored</h3>
          <p>No accounts, no cookies, no tracking. SayShape keeps nothing you send. <a :href="href('/privacy.html')">Privacy</a></p>
        </li>
      </ul>
    </section>

    <!-- Install -->
    <section id="install" class="section" aria-labelledby="install-title">
      <div class="head reveal">
        <p class="eyebrow">Install</p>
        <h2 id="install-title">Add it to Claude, ChatGPT, Slack, Cursor or VS&nbsp;Code</h2>
      </div>
      <div class="install-grid">
        <div class="panel reveal" style="--i: 0">
          <h3>On your computer</h3>
          <p>Finds Claude, Cursor, VS Code, Claude Code and Codex and sets each one up. Needs Node.js 20+.</p>
          <div class="cmd" role="group" aria-label="Install command">
            <span class="prompt" aria-hidden="true">$</span><code>{{ INSTALL }}</code>
            <button type="button" class="cmd-copy" :aria-label="copied === 'install' ? 'Copied' : 'Copy the install command'" @click="copy('install', INSTALL)">{{ copied === "install" ? "Copied" : "Copy" }}</button>
          </div>
        </div>
        <div class="panel reveal" style="--i: 1">
          <h3>On Claude on the web or ChatGPT</h3>
          <p>Add this address as a custom connector. <a :href="href('/docs/integration/mcp.html')">Setup for every app</a></p>
          <div class="cmd" role="group" aria-label="Connector address">
            <code>{{ PUBLIC_MCP }}</code>
            <button type="button" class="cmd-copy" :aria-label="copied === 'mcp' ? 'Copied' : 'Copy the connector address'" @click="copy('mcp', PUBLIC_MCP)">{{ copied === "mcp" ? "Copied" : "Copy" }}</button>
          </div>
        </div>
        <div class="panel wide reveal" style="--i: 2">
          <div>
            <h3>On Slack</h3>
            <p>Ask Slackbot, and the answer is a chart, form or calculator you can use. Slack opens with everything filled in: pick your workspace, then create and install. <a :href="href('/docs/integration/mcp.html#slack')">Slack setup</a></p>
          </div>
          <a class="btn primary" :href="ADD_TO_SLACK" target="_blank" rel="noopener">Add to Slack</a>
        </div>
      </div>
    </section>

    <!-- Developers -->
    <section class="section dev" aria-labelledby="dev-title">
      <div class="dev-text reveal">
        <p class="eyebrow">For developers</p>
        <h2 id="dev-title">Add it to your own chatbot or app</h2>
        <p>The engine is one npm package with no dependencies. Pass it your model’s stream and it draws each line as it arrives, then hands your code the actions people take. A spec can’t run code, so a model can’t either.</p>
        <ul class="frameworks" aria-label="Guides by framework">
          <li v-for="f in FRAMEWORKS" :key="f.name"><a :href="href(f.page)">{{ f.name }}</a></li>
        </ul>
      </div>
      <div class="code reveal" style="--i: 1">
        <div class="code-bar">
          <code class="code-lib">{{ LIB }}</code>
          <button type="button" class="cmd-copy" :aria-label="copied === 'lib' ? 'Copied' : 'Copy the npm command'" @click="copy('lib', LIB)">{{ copied === "lib" ? "Copied" : "Copy" }}</button>
        </div>
        <div class="code-body">
          <pre tabindex="0" role="region" aria-label="Code to stream a model's answer into SayShape"><code>{{ ownApp }}</code></pre>
          <button type="button" class="cmd-copy" :aria-label="copied === 'app' ? 'Copied' : 'Copy the code'" @click="copy('app', ownApp)">{{ copied === "app" ? "Copied" : "Copy" }}</button>
        </div>
      </div>
    </section>

    <!-- FAQ -->
    <section class="section faq" aria-labelledby="faq-title">
      <div class="reveal">
        <p class="eyebrow">FAQ</p>
        <h2 id="faq-title">Questions about SayShape</h2>
      </div>
      <div class="faq-list reveal" style="--i: 1">
        <details v-for="item in FAQ" :key="item.q" class="faq-item">
          <summary>{{ item.q }}</summary>
          <p>{{ item.a }}</p>
        </details>
      </div>
    </section>

    <!-- Closing -->
    <section class="section" aria-labelledby="close-title">
      <div class="closing reveal">
        <h2 id="close-title">Give your AI a way to <em>show</em> you.</h2>
        <p>Free, open source, and set up in one command.</p>
        <div class="actions center">
          <a class="btn light" :href="href('/chat.html')">Try it live <span aria-hidden="true">→</span></a>
          <a class="btn ghost" :href="REPO">View on GitHub</a>
        </div>
        <div class="cmd on-dark" role="group" aria-label="Install command">
          <span class="prompt" aria-hidden="true">$</span><code>{{ INSTALL }}</code>
          <button type="button" class="cmd-copy" :aria-label="copied === 'close' ? 'Copied' : 'Copy the install command'" @click="copy('close', INSTALL)">{{ copied === "close" ? "Copied" : "Copy" }}</button>
        </div>
      </div>
    </section>

    <!-- Footer -->
    <footer class="foot">
      <div class="foot-brand">
        <p class="foot-logo">SayShape<span>.</span></p>
        <p>Generative UI for the AI you already use. Open source under the MIT License.</p>
      </div>
      <nav class="foot-cols" aria-label="Footer">
        <div>
          <h3>Product</h3>
          <a :href="href('/chat.html')">Try it live</a>
          <a :href="href('/examples/')">Examples</a>
          <a href="#install">Install</a>
        </div>
        <div>
          <h3>Docs</h3>
          <a :href="href('/docs/')">Overview</a>
          <a :href="href('/docs/integration/mcp.html')">Setup</a>
          <a :href="href('/docs/integration/embedding.html')">Embedding</a>
        </div>
        <div>
          <h3>Project</h3>
          <a :href="REPO">GitHub</a>
          <a :href="href('/docs/architecture/limitations.html')">Status</a>
          <a :href="href('/privacy.html')">Privacy</a>
          <a :href="href('/terms.html')">Terms of Service</a>
        </div>
      </nav>
    </footer>
  </div>
</template>

<style scoped>
.home { max-width: var(--ss-content); margin: 0 auto; padding: 0 var(--ss-gutter) 40px; overflow-x: clip }

h1, h2 { margin: 0; font-family: var(--sayshape-display); font-weight: 500; color: var(--vp-c-text-1); text-wrap: balance }
h1 { font-size: clamp(42px, 5vw, 70px); line-height: 1.02; letter-spacing: -0.03em }
h2 { font-size: clamp(32px, 3.6vw, 48px); line-height: 1.06; letter-spacing: -0.025em }
h1 em, h2 em, .slogan em { font-style: italic; color: var(--ss-coral) }
.slogan { margin: 0 0 18px; font-family: var(--sayshape-display); font-size: clamp(20px, 1.8vw, 24px); line-height: 1.3; color: var(--vp-c-text-2) }
h3 { margin: 0; font-size: 17px; font-weight: 600; line-height: 1.3; letter-spacing: -0.01em; color: var(--vp-c-text-1) }
a { color: var(--vp-c-text-1); font-weight: 500; text-decoration: underline; text-decoration-color: color-mix(in srgb, currentColor 30%, transparent); text-underline-offset: 3px }
a:hover { text-decoration-color: currentColor }
a:focus-visible, .btn:focus-visible { outline: 2px solid var(--vp-c-brand-1); outline-offset: 3px; border-radius: 6px }

.eyebrow { margin: 0 0 12px; font: 500 15px/1 var(--vp-font-family-base); color: var(--vp-c-text-2) }
.head { max-width: 720px; margin-bottom: clamp(32px, 4vw, 52px) }
.sub { margin: 16px 0 0; max-width: 56ch; font-size: 17px; line-height: 1.6; color: var(--vp-c-text-2) }

/* Buttons */
.actions { display: flex; flex-wrap: wrap; gap: 12px }
.btn { display: inline-flex; align-items: center; gap: 8px; min-height: 48px; padding: 0 24px; border-radius: 999px; font-size: 16px; font-weight: 600; text-decoration: none; transition: background 0.15s, transform 0.15s, box-shadow 0.15s }
.btn:hover { transform: translateY(-1px) }
.btn.primary { background: var(--vp-button-brand-bg); color: var(--vp-button-brand-text); box-shadow: var(--ss-lift-sm) }
.btn.primary:hover { background: var(--vp-button-brand-hover-bg) }
.btn.secondary { background: var(--ss-card); color: var(--vp-c-text-1); box-shadow: inset 0 0 0 1px var(--vp-c-border) }
.btn.secondary:hover { box-shadow: inset 0 0 0 1px var(--vp-c-text-2) }

/* Hero */
.hero { display: grid; grid-template-columns: minmax(0, 5fr) minmax(0, 7fr); gap: clamp(40px, 5vw, 80px); align-items: center; padding-top: clamp(40px, 6vw, 88px) }
.lede { margin: 24px 0 0; max-width: 36ch; font-size: clamp(18px, 1.5vw, 20px); line-height: 1.55; color: var(--vp-c-text-2) }
.hero .actions { margin-top: 36px }
.hero .cmd { margin-top: 20px }

/* Command boxes */
.cmd { display: flex; align-items: center; gap: 12px; max-width: 460px; min-height: 56px; padding: 6px 6px 6px 20px; border-radius: 12px; background: var(--ss-code-bg) }
.cmd.small { min-height: 46px; max-width: 400px; padding-left: 16px; background: transparent; box-shadow: inset 0 0 0 1px var(--vp-c-divider) }
.cmd.small code, .cmd.small .prompt { color: var(--vp-c-text-2); font-size: 14px }
.cmd.small .cmd-copy { min-height: 34px; min-width: 64px; background: var(--vp-c-bg-alt); color: var(--vp-c-text-1); font-size: 13px }
.cmd.small .cmd-copy:hover { background: var(--vp-c-divider) }
/* The prompt is drawn, not part of the text, so selecting or copying the command leaves it out. */
.prompt { flex: none; margin-right: -4px; font: 15px/1.6 var(--vp-font-family-mono); color: var(--ss-code-com); user-select: none }
.cmd code { flex: 1 1 auto; min-width: 0; overflow-x: auto; white-space: pre; padding: 0; background: none; font: 15px/1.6 var(--vp-font-family-mono); color: var(--ss-code-ink); scrollbar-width: none }
.cmd-copy { flex: none; min-width: 72px; min-height: 44px; padding: 0 14px; border: 0; border-radius: 8px; background: rgba(255, 255, 255, 0.1); color: var(--ss-code-ink); font: 500 14px var(--vp-font-family-base); cursor: pointer }
.cmd-copy:hover { background: rgba(255, 255, 255, 0.18) }
.cmd-copy:focus-visible { outline: 2px solid #9fc5ff; outline-offset: 2px }

/* Works with */
.works { display: flex; align-items: center; justify-content: space-between; gap: 16px 40px; flex-wrap: wrap; margin-top: clamp(64px, 8vw, 104px); padding: 28px 0; border-block: 1px solid var(--vp-c-divider) }
.works-label { margin: 0; font-size: 14px; color: var(--vp-c-text-2) }
.works-list { display: flex; flex-wrap: wrap; gap: 12px 36px; margin: 0; padding: 0; list-style: none }
.works-list li { font-family: var(--sayshape-display); font-size: 20px; font-weight: 600; color: var(--vp-c-text-1); opacity: 0.72; letter-spacing: -0.01em }

/* What it draws, in words */
.draws { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 32px; margin: 40px 0 0 }
.draws dt { font-size: 17px; font-weight: 600; color: var(--vp-c-text-1) }
.draws dd { margin: 8px 0 0; font-size: 15px; line-height: 1.6; color: var(--vp-c-text-2) }
.after { margin: 32px 0 0; font-size: 16px }
.frameworks { display: flex; flex-wrap: wrap; gap: 10px; margin: 24px 0 0; padding: 0; list-style: none }
.frameworks a { display: inline-flex; align-items: center; min-height: 44px; padding: 0 18px; border-radius: 999px; background: var(--ss-card); box-shadow: inset 0 0 0 1px var(--vp-c-border); font-size: 15px; text-decoration: none }
.frameworks a:hover { box-shadow: inset 0 0 0 1px var(--vp-c-text-2) }

/* Sections */
.section { padding-top: clamp(88px, 11vw, 144px) }

/* How it works */
.steps { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 20px; margin: 0; padding: 0; list-style: none; counter-reset: none }
.step { display: flex; flex-direction: column; padding: 28px; border-radius: 20px; background: var(--ss-card); box-shadow: 0 0 0 1px var(--vp-c-divider), var(--ss-lift-sm) }
.num { margin-bottom: 16px; font: 500 13px/1 var(--vp-font-family-mono); color: var(--vp-c-text-2) }
.step p { margin: 8px 0 24px; font-size: 15px; line-height: 1.55; color: var(--vp-c-text-2) }
.step-art { margin-top: auto; border-radius: 14px; min-height: 168px }
.step-art.ask { display: flex; align-items: flex-end; justify-content: flex-end; padding: 20px; background: var(--vp-c-bg-alt) }
.step-art.ask span { padding: 10px 16px; border-radius: 18px 18px 6px 18px; background: var(--ss-card); font-size: 14px; line-height: 1.45; box-shadow: 0 1px 2px var(--ss-shadow) }
.step-art.spec { margin-bottom: 0; padding: 16px 18px; overflow-x: auto; background: var(--vp-c-bg-alt); font: 12.5px/1.75 var(--vp-font-family-mono); color: var(--vp-c-text-1) }
.step-art.spec code { padding: 0; background: none; font: inherit; color: inherit }
.step-art.spec :deep(.line) { display: block; white-space: pre }
.step-art.mini { display: flex; flex-direction: column; gap: 12px; padding: 20px; background: var(--vp-c-bg-alt) }
.mini strong { font-size: 16px }
.mini-stats { display: grid; grid-template-columns: 1fr 1fr; gap: 10px }
.mini-stats span { display: flex; flex-direction: column; padding: 10px 12px; border-radius: 10px; background: var(--ss-card); font-size: 22px; font-weight: 600 }
.mini-stats small { font-size: 12px; font-weight: 500; color: var(--vp-c-text-2) }
.mini i { align-self: flex-start; padding: 7px 14px; border-radius: 999px; background: var(--vp-button-brand-bg); color: var(--vp-button-brand-text); font-style: normal; font-size: 13px; font-weight: 600 }

/* Why */
.features { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 40px 32px; margin: 0; padding: 0; list-style: none }
.feature { padding-top: 20px; border-top: 1px solid var(--vp-c-text-1) }
.feature p { margin: 8px 0 0; font-size: 15px; line-height: 1.6; color: var(--vp-c-text-2) }

/* Install */
.install-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 20px }
.panel { display: flex; flex-direction: column; padding: 32px; border-radius: 20px; background: var(--ss-card); box-shadow: 0 0 0 1px var(--vp-c-divider) }
.panel p { margin: 8px 0 24px; font-size: 15px; line-height: 1.6; color: var(--vp-c-text-2) }
.panel .cmd { max-width: none; margin-top: auto }
.panel .cmd code { font-size: 14px }
.panel.wide { grid-column: 1 / -1; flex-direction: row; align-items: center; justify-content: space-between; gap: 20px 40px }
.panel.wide p { margin-bottom: 0; max-width: 64ch }
.panel.wide .btn { flex: none; justify-content: center }

/* Developers */
.dev { display: grid; grid-template-columns: minmax(0, 5fr) minmax(0, 7fr); gap: 32px clamp(40px, 5vw, 80px); align-items: center }
.dev-text h2 { margin-bottom: 20px }
.dev-text p { margin: 0; max-width: 52ch; font-size: 17px; line-height: 1.6; color: var(--vp-c-text-2) }
.dev-text p + p { margin-top: 20px }
.code { border-radius: 18px; overflow: hidden; background: var(--ss-code-bg); box-shadow: var(--ss-lift) }
.code-bar { display: flex; align-items: center; gap: 14px; padding: 8px 8px 8px 18px; border-bottom: 1px solid rgba(255, 255, 255, 0.08) }
.code-lib { flex: 1; min-width: 0; padding: 0; background: none; font: 14px var(--vp-font-family-mono); color: var(--ss-code-ink); white-space: nowrap; overflow-x: auto }
.code-body { position: relative }
.code-body pre { margin: 0; padding: 24px 24px 26px; overflow-x: auto; font: 13.5px/1.8 var(--vp-font-family-mono); color: var(--ss-code-ink); white-space: pre }
.code-body pre:focus-visible { outline: 2px solid #9fc5ff; outline-offset: -2px }
.code-body code { padding: 0; background: none; font: inherit; color: inherit }
.code-body .cmd-copy { position: absolute; bottom: 10px; right: 10px; min-height: 36px; font-size: 13px }

/* FAQ */
.faq { display: grid; grid-template-columns: minmax(0, 5fr) minmax(0, 7fr); gap: 16px clamp(40px, 5vw, 80px); align-items: start }
.faq-item { border-bottom: 1px solid var(--vp-c-divider) }
.faq-item:first-child { border-top: 1px solid var(--vp-c-divider) }
.faq-item summary { display: flex; justify-content: space-between; align-items: center; gap: 16px; padding: 22px 0; font-size: 17px; font-weight: 600; cursor: pointer; list-style: none }
.faq-item summary::-webkit-details-marker { display: none }
.faq-item summary::after { content: "+"; flex: none; display: grid; place-items: center; width: 28px; height: 28px; border-radius: 50%; background: var(--vp-c-bg-alt); font-size: 18px; font-weight: 400; color: var(--vp-c-text-2); transition: transform 0.2s }
.faq-item[open] summary::after { transform: rotate(45deg) }
.faq-item summary:focus-visible { outline: 2px solid var(--vp-c-brand-1); outline-offset: 4px; border-radius: 4px }
.faq-item p { margin: 0 0 22px; max-width: 62ch; font-size: 16px; line-height: 1.6; color: var(--vp-c-text-2) }

/* Closing: a navy band, the one dark block on the page. */
.closing { display: flex; flex-direction: column; align-items: center; text-align: center; padding: clamp(56px, 7vw, 96px) clamp(24px, 5vw, 64px); border-radius: 28px; background: #171b32; color: #f9f7f2 }
.closing h2 { max-width: 16ch; color: #f9f7f2; font-size: clamp(36px, 4.6vw, 60px) }
.closing h2 em { color: #ff8f7a }
.closing p { margin: 18px 0 0; font-size: 18px; color: #c9c7d3 }
.actions.center { justify-content: center; margin-top: 32px }
.btn.light { background: #f9f7f2; color: #171b32 }
.btn.light:hover { background: #ffffff }
.btn.ghost { color: #f9f7f2; box-shadow: inset 0 0 0 1px rgba(255, 255, 255, 0.3) }
.btn.ghost:hover { box-shadow: inset 0 0 0 1px rgba(255, 255, 255, 0.7) }
.closing .btn:focus-visible { outline-color: #9fc5ff }
.cmd.on-dark { width: 100%; text-align: left; margin-top: 28px; background: rgba(255, 255, 255, 0.06); box-shadow: inset 0 0 0 1px rgba(255, 255, 255, 0.12) }

/* Footer */
.foot { display: grid; grid-template-columns: minmax(0, 5fr) minmax(0, 7fr); gap: 40px clamp(40px, 5vw, 80px); margin-top: clamp(72px, 9vw, 112px); padding-top: 40px; border-top: 1px solid var(--vp-c-divider) }
.foot-logo { margin: 0 0 10px; font-family: var(--sayshape-display); font-size: 24px; font-weight: 600; color: var(--vp-c-text-1) }
.foot-logo span { color: var(--ss-coral) }
.foot-brand p:not(.foot-logo) { margin: 0; max-width: 36ch; font-size: 14px; line-height: 1.6; color: var(--vp-c-text-2) }
.foot-cols { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 24px }
.foot-cols div { display: flex; flex-direction: column; gap: 10px }
.foot-cols h3 { margin-bottom: 4px; font-size: 13px; font-weight: 600; letter-spacing: 0.06em; text-transform: uppercase; color: var(--vp-c-text-2) }
.foot-cols a { font-size: 15px; font-weight: 400; text-decoration: none; color: var(--vp-c-text-1) }
.foot-cols a:hover { color: var(--ss-coral-ink) }

/* Dark mode */
:global(.dark) .cmd:not(.small):not(.on-dark) { background: var(--vp-c-bg-elv); box-shadow: inset 0 0 0 1px var(--vp-c-divider) }
:global(.dark) .code { background: var(--vp-c-bg-elv); box-shadow: 0 0 0 1px var(--vp-c-divider), var(--ss-lift) }
:global(.dark) .feature { border-top-color: var(--vp-c-border) }
:global(.dark) .closing { background: var(--vp-c-bg-elv); box-shadow: 0 0 0 1px var(--vp-c-divider) }

@media (max-width: 960px) {
  .hero, .dev, .faq, .foot { grid-template-columns: minmax(0, 1fr) }
  .lede { max-width: 44ch }
  .steps { grid-template-columns: minmax(0, 1fr) }
  .step-art { min-height: 0 }
  .features, .draws { grid-template-columns: repeat(2, minmax(0, 1fr)) }
  .install-grid { grid-template-columns: minmax(0, 1fr) }
  /* Stacked, the third step comes into view on its own: build its screen straight away. */
  .reveals .step.in .step-art.mini > :nth-child(1) { animation-delay: 0.35s }
  .reveals .step.in .step-art.mini > :nth-child(2) { animation-delay: 0.5s }
  .reveals .step.in .step-art.mini > :nth-child(3) { animation-delay: 0.65s }
}
@media (max-width: 560px) {
  .hero { padding-top: 24px; gap: 40px }
  h1 { font-size: 40px }
  .lede { margin-top: 18px; font-size: 17px }
  .hero .actions { margin-top: 28px }
  .btn { flex: 1 1 auto; justify-content: center }
  .works { flex-direction: column; align-items: flex-start }
  .works-list { gap: 10px 24px }
  .works-list li { font-size: 17px }
  .features, .draws { grid-template-columns: minmax(0, 1fr); gap: 28px }
  .step, .panel { padding: 22px }
  .panel.wide { flex-direction: column; align-items: stretch }
  .sub, .dev-text p { font-size: 16px }
  .cmd { padding-left: 16px; gap: 8px }
  .cmd code, .prompt { font-size: 14px }
  .code-body pre { padding: 18px 18px 64px; font-size: 12.5px }
  .closing { border-radius: 20px }
  .foot-cols { grid-template-columns: repeat(2, minmax(0, 1fr)) }
}

/* Load-in: the hero's text arrives in order. */
@keyframes rise { from { opacity: 0; transform: translateY(14px) } to { opacity: 1; transform: none } }
.hero-text > * { animation: rise 0.6s cubic-bezier(0.2, 0.7, 0.2, 1) both }
.hero-text > :nth-child(2) { animation-delay: 0.06s }
.hero-text > :nth-child(3) { animation-delay: 0.12s }
.hero-text > :nth-child(4) { animation-delay: 0.18s }
.hero-text > :nth-child(5) { animation-delay: 0.24s }
/* Scroll reveals (see the script): hidden until seen, then they rise in, one after another.
   The hover lift uses `translate`, not `transform`, so it never fights the reveal. */
.reveals .reveal { opacity: 0; transform: translateY(18px); transition: opacity 0.6s ease, transform 0.6s cubic-bezier(0.2, 0.7, 0.2, 1), translate 0.25s ease, box-shadow 0.25s ease; transition-delay: calc(var(--i, 0) * 80ms), calc(var(--i, 0) * 80ms), 0s, 0s }
.reveals .reveal.in { opacity: 1; transform: none }

/* Hover lift on cards and panels. */
.step, .panel { transition: translate 0.25s ease, box-shadow 0.25s ease }
.step:hover, .panel:hover { translate: 0 -4px; box-shadow: 0 0 0 1px var(--vp-c-border), var(--ss-lift) }

/* "show" gets a coral underline drawn under it: on load in the hero, when the closing band comes into view. */
h1 em, h2 em { background: linear-gradient(currentColor, currentColor) no-repeat 0 94% / 100% 0.06em; padding-bottom: 0.04em }
@keyframes underline { from { background-size: 0% 0.06em } to { background-size: 100% 0.06em } }
h1 em { animation: underline 0.8s 0.7s cubic-bezier(0.6, 0, 0.2, 1) both }
.reveals .closing em { background-size: 0% 0.06em }
.reveals .closing.in em { animation: underline 0.8s 0.5s cubic-bezier(0.6, 0, 0.2, 1) both }

/* How it works plays in order once it's seen: the question pops in, the spec types out line by line, then the screen builds. */
@keyframes pop { from { opacity: 0; transform: translateY(8px) scale(0.92) } to { opacity: 1; transform: none } }
@keyframes type { from { clip-path: inset(0 100% 0 0) } to { clip-path: inset(0 0 0 0) } }
@keyframes rise-sm { from { opacity: 0; transform: translateY(10px) } to { opacity: 1; transform: none } }
.reveals .step.in .step-art.ask span { animation: pop 0.5s 0.35s cubic-bezier(0.2, 0.9, 0.3, 1.2) both }
.reveals .step.in .step-art.spec :deep(.line) { animation: type 0.35s steps(18, end) both; animation-delay: calc(0.6s + var(--n, 0) * 0.3s) }
.step-art.spec :deep(.line:nth-child(2)) { --n: 1 }
.step-art.spec :deep(.line:nth-child(3)) { --n: 2 }
.step-art.spec :deep(.line:nth-child(4)) { --n: 3 }
.step-art.spec :deep(.line:nth-child(5)) { --n: 4 }
.step-art.spec :deep(.line:nth-child(6)) { --n: 5 }
.step-art.spec :deep(.line:nth-child(7)) { --n: 6 }
.reveals .step.in .step-art.mini > * { animation: rise-sm 0.5s cubic-bezier(0.2, 0.7, 0.2, 1) both }
.reveals .step.in .step-art.mini > :nth-child(1) { animation-delay: 2.7s }
.reveals .step.in .step-art.mini > :nth-child(2) { animation-delay: 2.9s }
.reveals .step.in .step-art.mini > :nth-child(3) { animation-delay: 3.1s }

@media (prefers-reduced-motion: reduce) {
  .hero-text > *, h1 em { animation: none }
  .btn:hover, .step:hover, .panel:hover { transform: none; translate: none }
  .step, .panel { transition: none }
}
</style>
