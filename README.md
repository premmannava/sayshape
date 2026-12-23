<h1 align="center">SayShape: generative UI for AI chatbots</h1>

<p align="center"><b>A free, open-source generative UI library: your AI draws charts, dashboards, forms and tables right inside your own chatbox.</b><br>
It also works inside Claude, ChatGPT, Slack and VS Code, through an MCP server. The interface appears while the model is still writing, and nothing the model writes is ever run as code.</p>

<p align="center">
  <a href="https://www.npmjs.com/package/sayshape"><img src="https://img.shields.io/npm/v/sayshape" alt="npm version"></a>
  <a href="https://github.com/premmannava/sayshape/actions/workflows/ci.yml"><img src="https://github.com/premmannava/sayshape/actions/workflows/ci.yml/badge.svg" alt="CI"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue" alt="MIT license"></a>
  <img src="https://img.shields.io/badge/runtime%20dependencies-0-brightgreen" alt="No runtime dependencies">
  <a href="https://glama.ai/mcp/connectors/io.github.premmannava/sayshape-mcp"><img src="https://glama.ai/mcp/connectors/io.github.premmannava/sayshape-mcp/badges/score.svg" alt="SayShape MCP connector on Glama" height="20"></a>
  <a href="https://glama.ai/mcp/servers/premmannava/sayshape"><img src="https://glama.ai/mcp/servers/premmannava/sayshape/badges/score.svg" alt="SayShape MCP server on Glama" height="20"></a>
  <a href="https://m8ven.ai/mcp/premmannava/sayshape?s=readme" rel="noopener"><img src="https://m8ven.ai/badge/mcp/premmannava/sayshape" alt="M8ven Score" height="20"></a>
</p>

<p align="center">
<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/hero-dark.gif">
  <img src="docs/images/hero-light.gif" width="880" alt="One request answered by Claude Sonnet 5.5 in two formats, replayed in real time. The SayShape answer is a finished, working chart after 2.2 seconds and 616 characters. The HTML answer is still being written, and finishes after 11.8 seconds and 5,196 characters. Then the Month toggle is pressed on the SayShape chart and it redraws.">
</picture>
<br><sub>One request, answered by the same model two ways, in real time. SayShape: a working chart in 2.2 seconds. HTML: 11.8 seconds.</sub>
</p>

<p align="center">
  <b><a href="https://youtu.be/AHwT0vcnILk">Watch the 1-minute video</a></b> ·
  <b><a href="https://sayshape.dev/examples/">Examples</a></b> ·
  <b><a href="https://sayshape.dev/docs/">Docs</a></b> ·
  <b><a href="https://sayshape.dev/docs/integration/mcp">Use it in Claude, ChatGPT or Slack</a></b>
</p>

## What you can use it for

- **Show charts in an AI chatbot.** Someone asks about their numbers and the answer is a chart they can hover, switch and filter: bar, line, area, stacked, pie, donut, scatter, funnel, waterfall, bullet, heatmap, treemap or Sankey.
- **Answer with a dashboard.** Key numbers, charts and tables together on one screen, with filters that update all of them.
- **Collect input in the chat.** Forms, calculators, checklists and booking screens, drawn by the model and handled by your code.
- **Draw diagrams and plans.** Flow diagrams, org charts, boards, schedules and timelines.
- **Give an LLM agent a user interface.** It works with any model that writes text, in React, Vue, Svelte, Angular or plain JavaScript.

[See live examples](https://sayshape.dev/examples/), or [try it in your browser](https://sayshape.dev/chat.html) with nothing to install.

## Draw charts and dashboards in Claude, ChatGPT, Slack, Cursor and VS Code

The SayShape MCP server works in Claude, ChatGPT, Slack, VS Code, Cursor and other chat apps that support [MCP Apps](https://modelcontextprotocol.io/docs/extensions/apps). Ask a question, and the answer is a working interface inside the conversation.

```bash
npx -y sayshape-mcp install
```

This finds the AI apps on your computer and adds SayShape to them. Setup for each app, and hosting it for a team, are in [`mcp/README.md`](mcp/README.md#install).

**In Slack:** [add SayShape to your workspace](https://sayshape.dev/docs/integration/mcp#slack), then ask Slackbot for a chart, form or calculator.

Ask for a change and the updated interface appears below, with the values you set kept. This works with the server installed on your computer, in chat apps that support it. It isn't on the hosted server yet: there, the model draws the whole interface again.

<p align="center">
<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/vscode-dark.png">
  <img src="docs/images/vscode-light.png" width="440" alt="GitHub Copilot's chat in VS Code. The request reads: show monthly sales for January to June as bars, with last year as a line and a target at 16,000. Below it, drawn inside the chat by the SayShape MCP server, is a card titled Monthly sales with six bars, a line for last year, a dashed target line labelled Target $16,000 and a legend.">
</picture>
<br><sub>One request in GitHub Copilot's chat in VS Code, answered with a working chart inside the conversation.</sub>
</p>

## Working charts and calculators in your Markdown files

Put a `sayshape` block in any Markdown file, and it draws itself in the preview: sliders move, boxes tick and charts update. Anywhere else, it stays readable text.

- **In VS Code:** install [SayShape for Markdown](https://marketplace.visualstudio.com/items?itemName=premmannava.sayshape-markdown). It can also teach Claude Code, Copilot, Codex and other AI tools to write the blocks for you.
- **In your browser:** paste a file into the [Markdown preview](https://sayshape.dev/markdown.html), with nothing to install.

<p align="center">
  <img src="docs/images/vscode-markdown.png" width="880" alt="A Markdown file open in VS Code, with its preview beside it. In the preview, the sayshape blocks are a trip cost calculator with sliders, a bar chart and a board of jobs.">
</p>

## Add generative UI to your own chatbot or app

```bash
npm install sayshape
```

```ts
import { SayShape, coreComponents } from "sayshape";

const ui = new SayShape(document.querySelector("canvas")!, { components: coreComponents });

ui.setSpec(`
state count=0
card
  text "Pressed {count} times"
  button "Press me" on=inc:count
  button "Save" variant=secondary on=emit:save:{count}
`);

// The only thing that leaves a screen: an action your app chose to listen for.
ui.on("action", ({ name, value }) => console.log(name, value));
```

To have a model write the spec, `sayshape/model` streams it from any OpenAI-compatible endpoint, checks it and asks once for a fix ([Connecting a model](docs/model.md)). There are versions for [React](docs/integration/react.md), [Vue](docs/integration/vue.md) and [Svelte](docs/integration/svelte.md), and a [web component](docs/integration/web-component.md) for Angular and plain HTML.

## What the AI writes

This is the whole SayShape answer from the picture at the top, exactly as the model wrote it:

```
state view="Week" week=[{label: "Mon", signups: 30}, {label: "Tue", signups: 42}, {label: "Wed", signups: 38}, {label: "Thu", signups: 51}, {label: "Fri", signups: 47}, {label: "Sat", signups: 22}, {label: "Sun", signups: 18}] month=[{label: "Week 1", signups: 210}, {label: "Week 2", signups: 245}, {label: "Week 3", signups: 230}, {label: "Week 4", signups: 268}]
derive shown={view == 'Week' ? week : month}
card
  text "Signups" style=title
  segmented bind=view options="Week,Month"
  stat label="Total signups" value={number(sum(shown, 'signups'))}
  chart kind=bar items=shown x=label y=signups format=number
```

- **One element per line.** Each finished line is drawn at once, and a half-written answer is still a valid, smaller screen.
- **State, not code.** `state` holds the data, `derive` keeps a value up to date and `bind=` connects a control to it. Pressing Month changes `view`, and the total and the chart follow.
- **No colors, fonts or sizes.** The model picks roles such as `style=title`, and your theme decides how they look.

## Why not just let the AI write HTML?

- **Nothing runs as code.** A spec can only use SayShape's elements, expressions and actions. There is no route to JavaScript, so there is nothing to sandbox.
- **It matches your design.** Every element uses your theme, so every answer looks like part of your app.
- **Smaller and faster.** Drawing and interactions are built into the engine, so the model writes a few lines instead of a page of markup and script.
- **It fixes its own mistakes.** A bad line is skipped and reported with its line number and how to fix it, and the rest still draws.

Because there is so little to get right, small, fast and local models can write it too, not only the largest ones.

## What's in it

- **65 components**: layout, text and icons, forms, tables, 14 kinds of chart, boards, flow diagrams, schedules and timelines. [Browse them all](https://sayshape.dev/docs/components/).
- **An engine with no dependencies**: its own parser, layout, painter and input handling on one `<canvas>`, about 170 KB gzipped.
- **Accessible and themeable**: screen readers, keyboards, light and dark mode, and your own colors and fonts.
- **Testing tools**: `sayshape/testing` runs the real engine in Node, so a generated screen can be pressed and checked without a browser.
- **Slide decks**: `deck` and `slide` show 16:9 slides one at a time ([slide decks](docs/language.md#slide-decks)).
- **Experimental, off by default**: pictures and animations drawn from shapes, and screens that change on a timer or can be dragged ([scenes](docs/engine.md#scenes-experimental-off-by-default) and [behavior](docs/engine.md#behavior-experimental-off-by-default)).

## Documentation

The [website](https://sayshape.dev/docs/) is the best place to read, because every example on it runs live. The same reference is in this repository:

| | |
|---|---|
| [The language](docs/language.md) | Elements, state, derived values, expressions, actions, lists, screens and conditions |
| [Components](docs/components.md) | Every component's props and an example, generated from the code |
| [Using the engine](docs/engine.md) | Options, methods, events, theming, accessibility and debugging |
| [React](docs/integration/react.md), [web component](docs/integration/web-component.md), [Vue](docs/integration/vue.md) and [Svelte](docs/integration/svelte.md) | `sayshape/react`, `sayshape/element`, `sayshape/vue` and `sayshape/svelte`: SayShape in your framework |
| [Connecting a model](docs/model.md) | `sayshape/model`, the guide and its sizes, and scoring a model yourself |
| [The MCP server](mcp/README.md) | SayShape inside chat apps, and hosting it for a team |
| [The VS Code extension](vscode/README.md) | `sayshape` blocks in the Markdown preview |
| [Working on SayShape](docs/development.md) | Commands, tests, writing a component and the project's layout |
| [Limitations](docs/limitations.md) and [the plan](docs/PLAN.md) | What's missing today and what comes next |

## Contributing

```bash
git clone https://github.com/premmannava/sayshape.git
cd sayshape
npm install
npm run dev     # the playground, with live reload
npm test
```

[Working on SayShape](docs/development.md) has the rest. The rules that keep the project's guarantees are in [`CLAUDE.md`](CLAUDE.md), written for AI assistants and just as useful to people.

## License

[MIT](LICENSE).
