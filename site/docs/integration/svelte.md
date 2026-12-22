---
title: Generative UI in Svelte
description: Let an AI answer with charts, dashboards and forms inside your Svelte app. SayShape is a free, open-source generative UI library with streaming and one Svelte action.
---

# Generative UI in Svelte

SayShape is a free, open-source generative UI library: a model writes a short spec, and SayShape draws it as a working screen inside your Svelte app. It comes as one action, `use:sayshape`, for Svelte 4 and 5. The examples here use Svelte 5.

```bash
npm install sayshape
```

## Show a screen

```svelte
<!-- TripCard.svelte -->
<script>
  import { sayshape } from "sayshape/svelte";

  const spec = `state days=2
card
  text "Yosemite weekend" style=title
  stat label="Days" value={days}
  button "Add day" on=inc:days
  button "Book" on=emit:book:{days}`;

  const onAction = (e) => console.log(e.name, e.value); // "book", 2
</script>

<div use:sayshape={{ spec, onAction }}></div>
```

**Add day** works without any Svelte state, because the state lives in the spec. **Book** calls `onAction`. When `spec` changes, the screen updates and keeps its state.

## Stream a model's answer

Set `streaming` while text is still arriving, and the screen draws line by line. `generateSpec` calls the model, removes code fences, checks the result and asks once for a fix if something is wrong:

```svelte
<!-- ChatAnswer.svelte -->
<script>
  import { coreComponents, Registry } from "sayshape";
  import { generateSpec } from "sayshape/model";
  import { sayshape } from "sayshape/svelte";

  const registry = new Registry(coreComponents);
  let spec = $state("");
  let streaming = $state(false);

  async function ask(request) {
    spec = "";
    streaming = true;
    try {
      const result = await generateSpec({
        config: { url: "/api/model", model: "your-model" },
        registry,
        request,
        onText: (text) => (spec += text),
        onReset: () => (spec = ""), // a fix is coming: start the screen over
      });
      spec = result.spec;
    } finally {
      streaming = false;
    }
  }
</script>

<button onclick={() => ask("A booking form for a cabin, 2 to 6 guests")}>Ask</button>
<div use:sayshape={{ spec, streaming }}></div>
```

`url` is a route on your own server that adds the API key. SayShape adds `/chat/completions` to it, so this example posts to `/api/model/chat/completions`. Never put a model's API key in Svelte code: anyone can read it in the browser. [Connecting a model](./model) covers the server side.

## Server rendering

Svelte doesn't run actions on the server, so the server sends an empty element and the screen is drawn in the browser.

## Where to go next

- [Svelte reference](https://github.com/premmannava/sayshape/blob/main/docs/integration/svelte.md): every parameter, and how to reach the engine.
- [Themes](./themes): match your app's colors and fonts.
- [Host data and events](./host-data): give a screen your app's data.
- [How to show charts in an AI chatbot](./charts-in-a-chatbot).
