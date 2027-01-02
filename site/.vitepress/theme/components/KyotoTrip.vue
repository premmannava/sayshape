<script setup lang="ts">
import { ref, onMounted, onBeforeUnmount } from "vue";
import { SayShape, coreComponents, lightTheme } from "@sayshape/index";
function trip(rain: boolean) {
  const days = [
    [
      "Gion at dusk",
      "Walk the lantern-lit lanes of Hanamikoji.",
      "Follow the Shirakawa canal to dinner.",
    ],
    [
      "Bamboo & river",
      "Start in the Arashiyama bamboo grove.",
      "Cross Togetsukyo Bridge for a riverside lunch.",
    ],
    rain
      ? [
          "A rainy day indoors",
          "Explore the Kyoto Railway Museum.",
          "Try a wagashi workshop and whisk matcha.",
        ]
      : [
          "Through the red gates",
          "Walk the torii trail at Fushimi Inari.",
          "Take the train to Uji for a riverside tea break.",
        ],
    [
      "Market morning",
      "Sample pickles and grilled mochi at Nishiki Market.",
      "Browse the shops along Teramachi.",
    ],
    [
      "A day in Nara",
      "Take a morning train to Nara Park.",
      "Visit the Great Buddha at Todai-ji.",
    ],
    [
      "The eastern hills",
      "Visit Ginkaku-ji and walk the Philosopher’s Path.",
      "Finish at the brick aqueduct in Nanzen-ji.",
    ],
    [
      "One last bowl",
      "Visit the gardens at Shosei-en.",
      "Have ramen at Kyoto Station before leaving.",
    ],
  ];
  return `state view=days rooms=120 food=45 extras=30 d3=true
derive total={rooms*6+(food+extras)*7}
derive costs={[{label:"Stay",usd:rooms*6},{label:"Meals",usd:food*7},{label:"Outings",usd:extras*7}]}
tabs bind=view
  tab "Itinerary" value=days
${days
  .map(
    ([title, am, pm], i) =>
      `    accordion "0${i + 1}   ${title}" bind=d${i + 1}
      text "AM   ${am}"
      text "PM   ${pm}"
      check "Save day ${i + 1}" bind=save${i + 1}` +
      (i === 2
        ? `
      button "${rain ? "Restore the outdoor plan" : "Make Day 3 rain-friendly"}" on=emit:revise`
        : ""),
  )
  .join("\n")}
  tab "Budget" value=budget
    stat label="Estimated trip total · USD" value={money(total)}
    text "6 nights and 7 days for one. Flights excluded." tone=muted
    slider "Room per night · {money(rooms)}" bind=rooms min=60 max=300 step=10
    slider "Meals per day · {money(food)}" bind=food min=15 max=120 step=5
    slider "Outings per day · {money(extras)}" bind=extras min=10 max=100 step=5
    chart "Trip breakdown" kind=bar items=costs x=label y=usd format=money values=true
  tab "Packing" value=pack
    text "Before you go" style=title
    check "Passport" bind=passport
    check "Train tickets" bind=train
    check "Power adapter" bind=adapter
    check "Walking shoes" bind=shoes
    check "Compact umbrella" bind=umbrella
    button "Send packing update" on=emit:packing`;
}

const intro =
  "Check Save day 3, then make it rain-friendly. Watch the plan change and your checkmark stay.";
const canvas = ref<HTMLCanvasElement | null>(null);
const spec = ref(trip(false));
const message = ref(intro);
const toast = ref("");
let ui: SayShape | undefined;
let rain = false;
let timer: number | undefined;
function notice(text: string) {
  window.clearTimeout(timer);
  toast.value = text;
  timer = window.setTimeout(() => {
    toast.value = "";
  }, 3000);
}
function reset() {
  rain = false;
  spec.value = trip(false);
  ui?.setSpec(spec.value, { resetState: true });
  message.value = intro;
  notice("Trip reset");
}
const items = {
  passport: "passport",
  train: "train tickets",
  adapter: "power adapter",
  shoes: "walking shoes",
  umbrella: "compact umbrella",
};
onMounted(() => {
  if (!canvas.value) return;
  const engine = new SayShape(canvas.value, {
    components: coreComponents,
    padding: 14,
    theme: lightTheme,
  });
  ui = engine;
  engine.on("action", ({ name }) => {
    if (name === "revise") {
      rain = !rain;
      spec.value = trip(rain);
      // Keep the mounted engine and its bindings across the scripted follow-up.
      engine.setSpec(spec.value);
      const change = rain
        ? "Day 3 now includes a museum and a wagashi workshop."
        : "Day 3 is back outdoors in Fushimi and Uji.";
      message.value = change + " Your saved choices stayed in place.";
      notice(change);
    } else if (name === "packing") {
      const state = engine.shareableState();
      const left = Object.entries(items)
        .filter(([key]) => !state[key])
        .map(([, label]) => label);
      message.value = left.length
        ? Object.keys(items).length -
          left.length +
          " of 5 packed. Still needed: " +
          left.join(", ") +
          "."
        : "All five items are packed. Ready for Kyoto!";
      notice(message.value);
    }
  });
  engine.setSpec(spec.value);
});
onBeforeUnmount(() => {
  window.clearTimeout(timer);
  ui?.destroy();
});
</script>
<template>
  <div class="kyoto">
    <main>
      <header>
        <b>SayShape</b><span>Live demo</span
        ><button @click="reset">↺ Reset</button>
      </header>
      <section>
        <div class="cover">
          <svg viewBox="0 0 500 210" aria-hidden="true">
            <defs>
              <linearGradient id="sky" x2="0" y2="1">
                <stop stop-color="#508ca6" />
                <stop offset=".72" stop-color="#ffcf99" />
              </linearGradient>
              <g id="roof">
                <path
                  fill="#102b3a"
                  d="M-60 0 Q-23 1 0 -25 Q23 1 60 0 L47 7 H-47Z"
                />
                <path fill="#b74a35" d="M-31 7h62v24h-62z" />
                <path
                  stroke="#f1aa68"
                  stroke-width="5"
                  d="M-22 12v12m11-12v12M0 12v12m11-12v12m11-12v12"
                />
              </g>
            </defs>
            <path fill="url(#sky)" d="M0 0h500v210H0z" />
            <circle cx="352" cy="86" r="48" fill="#ffe9b3" />
            <path
              fill="#587d88"
              d="M0 155L95 90 182 126 262 68 390 149 468 99 500 105V210H0Z"
            />
            <path
              fill="#28536a"
              d="M0 180L130 124 237 174 322 135 422 162 500 120V210H0Z"
            />
            <g transform="translate(401 0)">
              <path stroke="#1a2b37" stroke-width="4" d="M0 17V62" />
              <use href="#roof" transform="translate(0 68) scale(.66)" />
              <use href="#roof" transform="translate(0 94) scale(.8)" />
              <use href="#roof" transform="translate(0 124) scale(.93)" />
              <use href="#roof" transform="translate(0 158) scale(1.1)" />
            </g>
            <path
              fill="#102b3a"
              d="M0 179L106 162 170 177 268 151 335 185 391 175 442 183 500 147V210H0Z"
            />
            <path
              fill="none"
              stroke="#17384a"
              stroke-width="2"
              d="M294 45q7 0 10 6 3-6 10-6m-48 14q6 0 9 5 3-5 9-5"
            />
          </svg>
          <small>JAPAN　/　7 DAYS</small>
          <h1>One week<br />in Kyoto</h1>
        </div>
        <div id="feed" aria-live="polite">{{ message }}</div>
        <div id="wrap"><canvas ref="canvas"></canvas></div>
      </section>
      <footer>
        Scripted replies · Runs on your device<a
          href="https://github.com/premmannava/sayshape"
          >View SayShape ↗</a
        >
      </footer>
      <details>
        <summary>How it works</summary>
        <p>
          SayShape draws the interactive reply. The sliders recalculate the
          chart locally. The Day 3 button sends an action to this page, which
          updates the same card with a prepared alternative. Packing submits a
          local summary. The demo runs locally without an AI service. Prices are
          illustrative. Reload to start fresh.
        </p>
      </details>
      <details>
        <summary>View the current SayShape spec</summary>
        <pre>{{ spec }}</pre>
      </details>
    </main>
    <div id="toast" role="status">{{ toast }}</div>
  </div>
</template>
<style scoped>
* {
  box-sizing: border-box;
}
.kyoto {
  min-height: 100vh;
  margin: 0;
  background: #edf2f5;
  color: #162c3c;
  font:
    16px/1.45 system-ui,
    sans-serif;
  color-scheme: light;
}
main {
  max-width: 660px;
  margin: auto;
  padding: 0 12px 32px;
}
header,
footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 17px 4px;
  font-size: 14px;
}
b {
  font-size: 19px;
  letter-spacing: -0.7px;
}
b:before {
  content: "";
  display: inline-block;
  width: 15px;
  height: 15px;
  background: #2365ea;
  border-radius: 50% 50% 3px 50%;
  margin-right: 7px;
}
button {
  font: inherit;
  color: #214d78;
  border: 0;
  background: none;
  padding: 9px;
  cursor: pointer;
}
section {
  background: white;
  overflow: hidden;
  border-radius: 22px;
  box-shadow: 0 8px 32px #2137540c;
}
.cover {
  position: relative;
  background: #123755;
  color: white;
  isolation: isolate;
  overflow: hidden;
  padding: 27px 22px;
}
.cover svg {
  position: absolute;
  right: 0;
  bottom: 0;
  height: 100%;
  z-index: -1;
}
.cover:before {
  content: "";
  position: absolute;
  inset: 0;
  background: linear-gradient(
    90deg,
    #122f48 5%,
    #122f48b0 42%,
    transparent 72%
  );
  z-index: 0;
}
h1,
small {
  position: relative;
}
h1 {
  font:
    normal clamp(38px, 8vw, 54px)/1.03 Georgia,
    serif;
  letter-spacing: -1.6px;
  margin: 10px 0 4px;
}
small {
  letter-spacing: 2px;
  font-size: 12px;
  font-weight: 650;
}
#feed {
  padding: 14px 18px;
  margin: 0 0 5px;
  font-size: 15px;
  background: #f1f7ff;
  color: #204465;
  border-bottom: 1px solid #e3edf8;
}
canvas {
  margin: 0;
  display: block;
  max-width: 100%;
}
#wrap {
  position: relative;
}
footer {
  flex-wrap: wrap;
  gap: 10px;
  color: #495f72;
}
a {
  color: #1556ae;
}
#toast {
  position: fixed;
  bottom: 16px;
  left: 50%;
  transform: translateX(-50%);
  padding: 12px 17px;
  background: #123755;
  color: white;
  border-radius: 15px;
  width: max-content;
  max-width: 90%;
  pointer-events: none;
}
#toast:empty {
  display: none;
}
summary {
  display: list-item;
  cursor: pointer;
  font-weight: 600;
}
details {
  padding: 8px;
  font-size: 15px;
}
pre {
  color: #162c3c;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
  background: white;
  padding: 12px;
}
</style>
