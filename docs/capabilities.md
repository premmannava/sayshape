# Adaptive guides (the default)

The full guide tells a model about every element: about 20,000 tokens. Most answers use a few of them. Adaptive guides give the model a small map of the language first, and then a guide for just the building blocks a screen needs, asked for together in one step. A common report is written from the map alone.

People still ask in their own words. Nobody names a capability, a profile or a difficulty: the model that answers the request does the choosing, from the map. There is no classifier, router or extra service. They are the default in the MCP server and in `generateSpec` when no `guide` is given; an app that passes its own `guide` gets it, exactly as before.

The code is in `src/capabilities.ts` (the map and the assembler), `src/model/adaptive.ts` (`generateAdaptive`) and `mcp/src/server.ts` (`setAdaptiveGuides`, on by default).

## The pieces

**The map** (`languageMap`): how the language fits together (state holds values, `derive` works values out, controls write state with `bind=`, `on=` actions change it or tell the app with `emit`, `each` repeats, a scene draws from state and the time `t`, `every` rules change state on a timer), the capabilities this app offers with one line on when to use each, every element's name by category, and the report syntax where reports are drawn. About 1,000 tokens.

**Capabilities** are building blocks that combine: `report`, `lists`, `calculations`, `forms`, `actions`, `layout`, `content`, `data`, `navigation`, `feedback`, and, where the app turns them on, `scenes`, `behavior`, `look`, `motion`, `pictures` and `design` (finished pieces: cards, posters, menus; asked for alone, its guide is about 750 tokens and nothing else). `full` is the whole compatible guide. They aren't app types: a budget screen is `lists`, `calculations` and `forms` together. The list, with when to use each, is `CAPABILITIES` in `src/capabilities.ts`.

**The assembler** (`assembleGuide`) takes capabilities and element names together and returns one guide: the shared rules once (format, expressions, actions, rules), the syntax of every element involved, full docs with an example for elements named on their own, and one worked example per capability where it teaches how the parts interact. Everything comes from the registry and `src/prompt.ts`: capabilities hold only which categories, elements, sections and examples they bring. An element registered tomorrow joins its category's capability with no change (`test/capabilities.test.ts` checks that no element can be missed).

- It follows the app: `scenes` only with the scene elements registered, `behavior` only with `behavior: true` (otherwise `drag=` is left out of every guide), `report` only with `presets: true`.
- An example is shown only if the guide's own elements can build it, so no control is added just to keep an example.
- Names are matched case-blind and in any order, and a singular or plural of a capability is that capability (`form` is `forms`) unless it's an element's own name (`list` is the element, `lists` the capability). The same set always gives the same text, so prompts and token counts are stable.
- A name that can't be used comes back in `problems`, with a message saying why and what to ask for instead (`"scenes" isn't available here: this app doesn't draw scenes. Ask for data or content instead.`).
- A capability brings what its guide relies on: `behavior` brings `button` (its guide says to add a Pause button), `scenes` brings `each` (a scene repeats shapes with `each items={range(n)}`).

## Old and new paths

| | Before | Now |
|---|---|---|
| SDK, `generateSpec` with no `guide` | Full guide (~20,750 tokens), one call | The map first: a report in one call, anything else in two (the first answer one line) |
| SDK, `generateSpec` with a `guide` | That guide, one call | Unchanged |
| SDK, the app knows what it builds | Full or compact guide, or a profile | `capabilities: [...]`: one call with their guide (~450 to ~4,000 tokens) |
| SDK, open-ended request | `generateReport`: report guide first, then the compact guide if the answer is `FULL` (two calls for anything but a report) | `generateAdaptive`: the map first. A report is answered there (one call). Otherwise the model answers `USE: forms, calculations`, then writes with that guide (two calls, the first answer one line) |
| MCP, first turn | Quick start in `show_interface` (syntax, element names, picks); a report isn't available | The map in `show_interface`, with the report syntax: a report needs no docs call |
| MCP, anything else | `sayshape_docs` with element names (one call, or more as the model finds it needs more) | `sayshape_docs` once with capabilities and elements together |

## In sayshape/model

The app knows what the screen needs: one call.

```ts
import { coreComponents, Registry } from "sayshape";
import { generateAdaptive } from "sayshape/model";

const r = await generateAdaptive({
  config: { url: "https://api.example.com/v1", model: "my-model", apiKey },
  registry: new Registry(coreComponents),
  request: "A sign-up form that checks the email before it can be sent",
  capabilities: ["forms"],
  guide: { actions: [{ name: "signup", value: "the email", description: "Create the account" }] },
});
// r.route: { kind: "known", chosenBy: "app", capabilities: ["forms"], calls: 1, ... }
```

An open-ended request: leave out `capabilities`. With `presets: true` (and the engine drawing with `presets: true`) a report comes back from the first call; anything else takes two calls, and `r.route` says what the model chose (`chosenBy: "model"`), what it asked for that couldn't be used, and how many calls it took. `r.usage` adds up every call.

The guide on its own, for apps that call their model themselves: `assembleGuide(registry, ["lists", "calculations", "forms"], options).text`, `languageMap(registry, options)`, or `languageGuide(registry, { capabilities: [...] })` (also what `generateSpec({ guide: { capabilities: [...] } })` sends). When a narrow guide isn't enough, `["full"]` or `fullGuide()` is the default guide, byte for byte.

## In sayshape/model, by default

`generateSpec` with no `guide` is `generateAdaptive` with no `capabilities`: the result also carries `route`. Pass a `guide` to keep the one-call path you had (`guide: {}` is the full guide, `{ mode: "compact" }`, a profile, or text of your own).

## In the MCP server

Nothing to set: `npx sayshape-mcp` gives adaptive guides.

`show_interface`'s description carries the map in place of the quick start, and `sayshape_docs` takes capabilities in `topics` and element names in `elements`, in one call: `{ "topics": ["forms", "calculations"], "elements": ["slider"] }`. Names it can't use come back under NOT INCLUDED with what to ask for instead, and nothing usable returns the map, never the whole guide by accident; `"full"` still gives it. The other topics (`expressions`, `rules`, `examples`, `chat`, `database`, `datasets`) work as before.

Reports are read with presets and drawn by the view (the server sets the view's `presets`) and by `--widget-dir` files, both with this server's own engine. The CDN page for text-only clients loads a pinned older engine (`PAGE_ENGINE_VERSION`, 0.1.1) that can't expand reports, so those clients aren't offered reports or behavior (neither in the map nor in `sayshape_docs`'s list of topics) and a report sent there is a problem to fix rather than a page that can't draw it. `mcp/scripts/e2e-report.mjs` checks all three in Chromium.

## A chart line that draws nothing

A report part that makes nothing is now an error on its own line (`This line chart isn't shown: siteVisits has no field "visitors". Its fields: week, sessions`), so a screen missing what was asked for is never reported as complete: `generateSpec` repairs it, and `show_interface` says part of the interface is missing.

The case seen with Haiku, `line siteVisits week sessions` on `report … data=siteVisits`, named the report's own list first, the way the guide's example names another list (`line targets month goal actual`). It was read as the chart's x field, which the rows don't have, so the chart was dropped with a warning and the rest of the report looked complete. The report's own list named first now means its rows, and that chart draws (`test/presets.test.ts`). Valid reports are unchanged.

## Not in the language yet: sharing a report's filter

A report's filters are state of its own (`reportRegion`, built by the expansion) that nothing outside the report is told about, so an input or a total elsewhere on the screen can't follow them. Guides that offer `report` with other capabilities say so, and a screen like "a budget that follows a category filter" is written from `lists`, `calculations` and `forms` instead (`test/capabilities.test.ts`, "a mixed screen"). Letting a report name its filter state (`filter=region as=picked`), so other elements can read it, would be a change to the preset, left for its own pull request.

## What's measured, and how

Everything checked here is deterministic, and no model runs:

- **Tests** establish assembly, routing mechanics, diagnostics and rendered behavior: `test/capabilities.test.ts` (the map, coverage, assembly, what each host offers, and four screens used through `render()`: a sales report whose filter and host data change, a form that can't be sent while invalid, a budget whose total reads the filtered rows, and a draggable scene that pauses), `test/model-adaptive.test.ts` (calls and routes against a scripted model), `mcp/test/adaptive-guides.test.ts`, and `mcp/scripts/e2e-report.mjs` in a browser.
