---
title: Generative UI in React
description: Let an AI answer with charts, dashboards and forms inside your React or Next.js app. SayShape is a free, open-source generative UI library with streaming and one React component.
---

# Generative UI in React

SayShape is a free, open-source generative UI library: a model writes a short spec, and SayShape draws it as a working screen inside your React app. It comes as one component, and works in Next.js.

```bash
npm install sayshape
```

## Show a screen

```tsx
// TripCard.tsx
import { SayShape } from "sayshape/react";

const spec = `state days=2
card
  text "Yosemite weekend" style=title
  stat label="Days" value={days}
  button "Add day" on=inc:days
  button "Book" on=emit:book:{days}`;

export function TripCard() {
  return <SayShape spec={spec} onAction={(e) => console.log(e.name, e.value)} />; // "book", 2
}
```

**Add day** works without any React state, because the state lives in the spec. **Book** calls `onAction`. When `spec` changes, the screen updates and keeps its state.

## Stream a model's answer

Set `streaming` while text is still arriving, and the screen draws line by line. `generateSpec` calls the model, removes code fences, checks the result and asks once for a fix if something is wrong:

```tsx
// ChatAnswer.tsx
import { useState } from "react";
import { coreComponents, Registry } from "sayshape";
import { generateSpec } from "sayshape/model";
import { SayShape } from "sayshape/react";

const registry = new Registry(coreComponents);

export function ChatAnswer() {
  const [spec, setSpec] = useState("");
  const [streaming, setStreaming] = useState(false);

  async function ask(request: string) {
    setSpec("");
    setStreaming(true);
    try {
      const result = await generateSpec({
        config: { url: "/api/model", model: "your-model" },
        registry,
        request,
        onText: (text) => setSpec((spec) => spec + text),
        onReset: () => setSpec(""), // a fix is coming: start the screen over
      });
      setSpec(result.spec);
    } finally {
      setStreaming(false);
    }
  }

  return (
    <>
      <button onClick={() => ask("A booking form for a cabin, 2 to 6 guests")}>Ask</button>
      <SayShape spec={spec} streaming={streaming} />
    </>
  );
}
```

`url` is a route on your own server that adds the API key. SayShape adds `/chat/completions` to it, so this example posts to `/api/model/chat/completions`. Never put a model's API key in React code: anyone can read it in the browser. [Connecting a model](./model) covers the server side.

## Use your own data

Pass rows your app already has with `data`, instead of asking the model to copy them:

```tsx
// Sales.tsx
import { SayShape } from "sayshape/react";

const rows = [
  { month: "Jan", revenue: 12000 },
  { month: "Feb", revenue: 18000 },
  { month: "Mar", revenue: 15000 },
];

export function Sales() {
  return <SayShape spec={`chart "Revenue" kind=line items=sales x=month y=revenue format=money`} data={{ sales: rows }} />;
}
```

Keep the same array between renders, with `useMemo` if you build it while rendering.

## Next.js

`sayshape/react` is already marked `"use client"`, so you can import it from a Server Component. The server renders an empty holder, and the screen is drawn in the browser. Handlers such as `onAction` can't be passed from a Server Component, so put those in a `"use client"` component of your own.

## Where to go next

- [React reference](https://github.com/premmannava/sayshape/blob/main/docs/integration/react.md): every prop, theming, and the engine ref.
- [Themes](./themes): match your app's colors and fonts.
- [The model guide](./model-guide): what the model is told, and how to add your own actions to it.
- [How to show charts in an AI chatbot](./charts-in-a-chatbot).
