---
title: Generative UI in Vue
description: Let an AI answer with charts, dashboards and forms inside your Vue 3 app. SayShape is a free, open-source generative UI library with streaming and one Vue component.
---

# Generative UI in Vue

SayShape is a free, open-source generative UI library: a model writes a short spec, and SayShape draws it as a working screen inside your Vue app. It comes as one component, for Vue 3.3 or newer.

```bash
npm install sayshape
```

## Show a screen

```vue
<!-- TripCard.vue -->
<script setup lang="ts">
import { SayShape } from "sayshape/vue";

const spec = `state days=2
card
  text "Yosemite weekend" style=title
  stat label="Days" value={days}
  button "Add day" on=inc:days
  button "Book" on=emit:book:{days}`;

function onAction(e: { name: string; value: unknown }) {
  console.log(e.name, e.value); // "book", 2
}
</script>

<template>
  <SayShape :spec="spec" @action="onAction" />
</template>
```

**Add day** works without any Vue state, because the state lives in the spec. **Book** emits `action`. When `spec` changes, the screen updates and keeps its state.

## Stream a model's answer

Set `streaming` while text is still arriving, and the screen draws line by line. `generateSpec` calls the model, removes code fences, checks the result and asks once for a fix if something is wrong:

```vue
<!-- ChatAnswer.vue -->
<script setup lang="ts">
import { ref } from "vue";
import { coreComponents, Registry } from "sayshape";
import { generateSpec } from "sayshape/model";
import { SayShape } from "sayshape/vue";

const registry = new Registry(coreComponents);
const spec = ref("");
const streaming = ref(false);

async function ask(request: string) {
  spec.value = "";
  streaming.value = true;
  try {
    const result = await generateSpec({
      config: { url: "/api/model", model: "your-model" },
      registry,
      request,
      onText: (text) => (spec.value += text),
      onReset: () => (spec.value = ""), // a fix is coming: start the screen over
    });
    spec.value = result.spec;
  } finally {
    streaming.value = false;
  }
}
</script>

<template>
  <button @click="ask('A booking form for a cabin, 2 to 6 guests')">Ask</button>
  <SayShape :spec="spec" :streaming="streaming" />
</template>
```

`url` is a route on your own server that adds the API key. SayShape adds `/chat/completions` to it, so this example posts to `/api/model/chat/completions`. Never put a model's API key in Vue code: anyone can read it in the browser. [Connecting a model](./model) covers the server side.

## Server rendering

Nothing is drawn on the server. The component renders an empty holder there, and the screen is drawn once the page is running in the browser.

## Where to go next

- [Vue reference](https://github.com/premmannava/sayshape/blob/main/docs/integration/vue.md): every prop and event, and the engine ref.
- [Themes](./themes): match your app's colors and fonts.
- [Host data and events](./host-data): give a screen your app's data.
- [How to show charts in an AI chatbot](./charts-in-a-chatbot).
