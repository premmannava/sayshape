---
title: How to show charts in an AI chatbot
description: Make your AI chatbot answer with real, interactive charts and dashboards instead of text. Free and open source, with any model, in React, Vue, Svelte, Angular or plain JavaScript.
---

# How to show charts in an AI chatbot

A language model can only write text, so a chart needs something to draw it. SayShape is a free, open-source library that does that: the model writes a few lines describing the chart, and SayShape draws it inside your chat while the model is still writing.

This is a real one. Press **Month**, or point at a bar:

```sayshape live
state view="Week" week=[{label: "Mon", signups: 30}, {label: "Tue", signups: 42}, {label: "Wed", signups: 38}, {label: "Thu", signups: 51}, {label: "Fri", signups: 47}, {label: "Sat", signups: 22}, {label: "Sun", signups: 18}] month=[{label: "Week 1", signups: 210}, {label: "Week 2", signups: 245}, {label: "Week 3", signups: 230}, {label: "Week 4", signups: 268}]
derive shown={view == 'Week' ? week : month}
card
  text "Signups" style=title
  segmented bind=view options="Week,Month"
  stat label="Total signups" value={number(sum(shown, 'signups'))}
  chart kind=bar items=shown x=label y=signups format=number
```

The text above it is the whole answer. The model never writes HTML or JavaScript, so there's no code to run or sandbox.

## In your own chatbot

```bash
npm install sayshape
```

Give SayShape a `<canvas>` where the answer goes, and send it the model's text as it arrives:

```ts
import { coreComponents, SayShape } from "sayshape";
import { generateSpec } from "sayshape/model";

export async function answerWithChart(canvas: HTMLCanvasElement, question: string) {
  const ui = new SayShape(canvas, { components: coreComponents });
  ui.beginStream();
  const result = await generateSpec({
    config: { url: "/api/model", model: "your-model" }, // a route on your server that adds the API key
    registry: ui.registry,
    request: question,
    onText: (text) => ui.push(text),
    onReset: () => ui.beginStream(), // a fix is coming: start the chart over
  });
  ui.endStream();
  return result;
}
```

`generateSpec` tells the model how to write SayShape, checks what comes back, and asks once for a fix if something is wrong. It works with any server that speaks the OpenAI chat completions format, and adds `/chat/completions` to your `url`. [Connecting a model](./model) has the details.

Using a framework? There's a page for [React](./react), [Vue](./vue), [Svelte](./svelte) and [Angular](./angular).

## In Claude, ChatGPT, Cursor or VS Code

You don't need to write any code there. Install the SayShape MCP server, then ask for a chart:

```bash
npx -y sayshape-mcp install
```

[In Claude, ChatGPT and other chat apps](./mcp) covers each app, and the hosted server for Claude on the web and ChatGPT.

## Which charts it can draw

| To show | Chart |
|---|---|
| Values side by side | Bar, horizontal bar |
| A trend over time | Line, area |
| Parts of a total | Stacked bar, pie, donut, treemap |
| Progress through stages | Funnel |
| What added up to a total | Waterfall |
| Results against goals | Bullet |
| Patterns across two dimensions | Heatmap |
| How two numbers relate | Scatter, bubble |
| Where amounts flow | Sankey |

The model picks one from the question. Charts can sit in a dashboard with key numbers, tables and filters, and everything on the screen updates together. [See live examples](/examples/).

## Use your own data, not the model's numbers

Models make mistakes when they copy long lists of numbers. Pass your app's rows in directly, and let the model describe only the chart. [Host data and events](./host-data) shows how.
