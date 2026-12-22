---
title: Generative UI in Angular
description: Add AI-generated charts, forms and dashboards to an Angular app with SayShape. Free and open source, with signals, streaming, lazy loading and server rendering.
---

# Generative UI in Angular

SayShape is a free, open-source generative UI library: a model writes a short spec, and SayShape draws it as a working screen inside your Angular app. In Angular you use it as a web component, `<say-shape>`, so there's no Angular package to install.

The examples here were run with Angular 22 and SayShape 1.2, in an app without zone.js. They use signals, `@defer` and `afterRenderEffect`.

```bash
npm install sayshape
```

## Show a screen

Import `sayshape/element` once, and add `CUSTOM_ELEMENTS_SCHEMA` so Angular accepts the tag:

```ts
// trip-card.ts
import { Component, CUSTOM_ELEMENTS_SCHEMA, signal } from '@angular/core';
import 'sayshape/element';

@Component({
  selector: 'app-trip-card',
  schemas: [CUSTOM_ELEMENTS_SCHEMA],
  template: `
    <say-shape [spec]="spec()" theme="auto" (sayshape-action)="onAction($event)"></say-shape>
  `,
})
export class TripCard {
  readonly spec = signal(`state days=2
card
  text "Yosemite weekend" style=title
  stat label="Days" value={days}
  button "Add day" on=inc:days
  button "Book" on=emit:book:{days}`);

  onAction(event: CustomEvent<{ name: string; value: unknown }>) {
    console.log(event.detail.name, event.detail.value); // "book", 2
  }
}
```

**Add day** works without any Angular code, because the state lives in the spec. **Book** sends an event to your component. When `spec` changes, the screen updates and keeps its state.

## Stream a model's answer

Set `[streaming]` while text is still arriving, and the screen draws line by line. `generateSpec` calls the model, removes code fences, checks the result and asks once for a fix if something is wrong:

```ts
// chat-answer.ts
import { Component, CUSTOM_ELEMENTS_SCHEMA, signal } from '@angular/core';
import { coreComponents, Registry } from 'sayshape';
import 'sayshape/element';
import { generateSpec } from 'sayshape/model';

const registry = new Registry(coreComponents);

@Component({
  selector: 'app-chat-answer',
  schemas: [CUSTOM_ELEMENTS_SCHEMA],
  template: `
    <button (click)="ask('A booking form for a cabin, 2 to 6 guests')">Ask</button>
    <say-shape [spec]="answer()" [streaming]="streaming()"></say-shape>
  `,
})
export class ChatAnswer {
  readonly answer = signal('');
  readonly streaming = signal(false);

  async ask(request: string) {
    this.answer.set('');
    this.streaming.set(true);
    try {
      const result = await generateSpec({
        config: { url: '/api/model', model: 'your-model' },
        registry,
        request,
        onText: (text) => this.answer.update((answer) => answer + text),
        onReset: () => this.answer.set(''), // a fix is coming: start the screen over
      });
      this.answer.set(result.spec);
    } finally {
      this.streaming.set(false);
    }
  }
}
```

`url` is a route on your own server that adds the API key. SayShape adds `/chat/completions` to it, so this example posts to `/api/model/chat/completions`. Never put a model's API key in Angular code: anyone can read it in the browser. [Connecting a model](./model) covers the server side and the other options.

## Load it only when it's needed

SayShape with `sayshape/model` is about 230 kB compressed. Imported at startup, that takes a new Angular app over its default 500 kB budget warning. `@defer` keeps it out of the first download:

```html
@defer (on viewport) {
  <app-chat-answer />
} @placeholder {
  <p>Loading</p>
}
```

A lazy route works the same way.

## Match your app's look

Bind `[theme]` to your app's own colors, and every element follows them:

```ts
theme = { background: '#f4f6f9', surface: '#ffffff', text: '#1b2533', accent: '#00695c', radius: 4 };
```

```html
<say-shape [spec]="spec()" [theme]="theme"></say-shape>
```

Set a new object when your app switches between light and dark. The [web component reference](https://github.com/premmannava/sayshape/blob/main/docs/integration/web-component.md#host-tokens) lists every value you can pass.

## Setting `options` or `components` {#options}

::: warning `[options]` and `[components]` do nothing in a template
SayShape reads both once, when the element joins the page. Angular adds the element first and sets its bindings afterwards, so they arrive too late, with no error.
:::

To set them, create the element in code. This small component does that, and also gives you typed inputs and outputs, so the components that use it don't need `CUSTOM_ELEMENTS_SCHEMA`:

```ts
// say-shape-view.ts
import { afterRenderEffect, Component, ElementRef, inject, input, output } from '@angular/core';
import type { SayShapeElement, SayShapeWrapperOptions, ThemeInput } from 'sayshape/element';
import 'sayshape/element';

@Component({ selector: 'app-say-shape', template: '' })
export class SayShapeView {
  readonly spec = input.required<string>();
  readonly streaming = input(false);
  readonly theme = input<ThemeInput>('auto');
  readonly options = input<SayShapeWrapperOptions>(); // read once
  readonly action = output<{ name: string; value: unknown }>();

  private readonly host: HTMLElement = inject(ElementRef).nativeElement;
  private view?: SayShapeElement;

  constructor() {
    afterRenderEffect(() => {
      const view = this.view ?? document.createElement('say-shape');
      view.spec = this.spec();
      view.streaming = this.streaming();
      view.theme = this.theme();
      if (this.view) return;

      view.options = this.options(); // before the element joins the page
      view.addEventListener('sayshape-action', (e) => this.action.emit(e.detail));
      this.host.append(view);
      this.view = view;
    });
  }
}
```

```html
<app-say-shape [spec]="spec()" [options]="{ minHeight: 400 }" (action)="onAction($event)" />
```

## Server rendering

Both ways work with Angular's server rendering and prerendering. The server sends an empty element, and the screen is drawn once the page loads in the browser, so text inside a SayShape screen isn't in the server's HTML.

## Where to go next

- [Host data and events](./host-data): give a screen your app's data, and act on what people press.
- [The model guide](./model-guide): what the model is told, and how to add your own actions to it.
- [Web component reference](https://github.com/premmannava/sayshape/blob/main/docs/integration/web-component.md): every property and event of `<say-shape>`.
- [How to show charts in an AI chatbot](./charts-in-a-chatbot).
- [Try it in your browser](/chat.html), with nothing to install.
