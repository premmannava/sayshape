# Using the engine

```bash
npm install sayshape
```

```ts
import { SayShape, coreComponents } from "sayshape";

const canvas = document.querySelector("canvas")!;
const ui = new SayShape(canvas, {
  components: coreComponents,
});

ui.setSpec(`
state count=0
card
  text "Clicked {count} times"
  button "Click me" on=inc:count
`);
```

The canvas fills its parent's width and grows to fit its content.

## Options

| Option | Default | Description |
|---|---|---|
| `components` | required | The components this instance understands |
| `theme` | `"auto"` | A `Theme`, or `"auto"` to follow light/dark mode and `--sayshape-*` CSS variables |
| `width` | parent width | A fixed width in CSS pixels |
| `minHeight` | `0` | Minimum canvas height |
| `padding` | `20` | Space around the whole screen |
| `animate` | `true` | Motion: new elements fade in, `enter=` entrances play ([Motion](language.md#motion)), values glide. `false`, or reduced motion (`reducedMotion`, else the system setting, which wins even over `true`), draws everything in its final state at once |
| `imageHosts` | `[]` | Hosts images may load from besides your own site; `COMMON_IMAGE_HOSTS` is a ready-made list ([Images](#images)) |
| `loadImage` | an `<img>` with CORS | Custom image loading, for tests, server rendering or signed URLs |
| `onWarning` | `console.warn` | Receives problems found while running, like a blocked image |
| `editor` | an `<input>` over the field | How text fields are typed into ([Typing](#typing)); `sayshape/testing` passes a fake one |
| `today` | the device's local day | Today's date as `() => "YYYY-MM-DD"`, for date pickers; fix it in tests and screenshots |
| `viewport` | from the window | The part of the canvas people can see, `() => ({ top, bottom })` in canvas pixels, for placing a select's list ([Popups](#popups)) |
| `pixelRatio` | the window's `devicePixelRatio` | Device pixels per CSS pixel in the canvas bitmap |
| `streamPlaceholders` | `false` | For specs written layout first, data last: while a spec streams in, names an element reads before their `state` line arrives draw as placeholders and aren't reported until `endStream()` ([Layout first while streaming](model.md#layout-first-while-streaming)) |
| `presets` | `false` | Expand `report` blocks into ordinary elements when the spec is read; `expandedSpec` shows the result ([the report preset](model.md#data-answers-with-the-report-preset-opt-in)) |
| `look` | `true` | Read a spec's look line (`look mood=bold type=editorial`), which lays look tokens over this theme, never colors of its own; `false` keeps the theme as it is and reports the line with a warning ([Look](language.md#look)). `sayshape.look` holds the choices in use |
| `behavior` | `false` | Experimental: `every` rules and dragging in scenes ([Behavior](#behavior-experimental-off-by-default)) |
| `changeChartShape` | `true` | A small button on charts that switches their shape (bars to a line, say) at once, with no model call and no new spec; `false` takes it away completely ([Changing a chart's shape](#changing-a-charts-shape)) |
| `clock` | the real clock | Where time comes from (`now`, `setTimeout`, `clearTimeout`): scene motion, fade-ins and rules. `sayshape/testing` passes one a test advances |
| `context` | none | `"chat"`: the view is inside a chat app's message, which frames it and gives the background (the engine never paints one; leave the page showing through). The compact scale and Hairline surfaces are then the default look: figures 24 px (22 on a phone, a canvas under 600 px) with the type scale to match, space 4/6/10/12/18, 32 px controls (34 on a phone), field text 14 px (16 on a phone, so phones don't zoom), tighter gaps in `column`, `row` and `grid`, list rows on one line where they fit; cards, lists and tables drawn with a 1 px line and no fill or shadow (popups and dialogs keep theirs); on a phone, controls keep their drawn size but get a hit area of 44 px where neighbours allow; and `padding` 12 (`CHAT_PADDING`). Host tokens (`themeFromTokens`) get the same scale and surfaces. A spec's `look density=` still wins. Leave it out for the look as before |
| `reducedMotion` | the system setting | Whether the person prefers reduced motion; with it nothing animates (as with `animate: false`), and rules wait for a first press or key |
| `sheets` | on a phone | Open lists, menus, calendars and dialogs as a sheet at the bottom of the screen, closed by a swipe down, wherever they fit there. By default on a canvas under 600 px where touch is the main pointer. In a frame taller than 640 px (some chat apps size it to its content) the bottom of the screen isn't known, so they open in place; `true` or `false` decides for yourself |
| `undo` | `true` | After a press removes something (`remove:`, `clear:`), the message has an Undo that puts it back, for at least 7 seconds or until the same data changes again (Ctrl+Z or Cmd+Z does the same). Never when the same press also runs `emit:` or `open:`, since your app may have acted on it. `false` turns it off |

**Changed with entrance motion:** reduced motion used to count only when `animate` was left out, and the `reducedMotion` option only held rules back. Now it wins over `animate: true`, and with it (or `animate: false`) nothing moves: fade-ins, gliding values, `enter=` entrances, an image's `zoom=slow` and scene motion are all drawn at rest. A host that passed `animate: true` to force motion for everyone no longer can; pass `reducedMotion: false` if you truly mean to ignore the person's setting.

## Methods

| Method | Description |
|---|---|
| `setSpec(text, { resetState? })` | Replace the whole spec |
| `beginStream({ keepState? })` | Start a streamed spec; clears state unless `keepState` |
| `push(chunk)` | Append streamed text. Only complete lines render |
| `endStream()` | Finish the stream and render the last line |
| `on(event, handler)` | Subscribe to an event; returns an unsubscribe function |
| `state.get(key)` / `state.set(key, value)` | Read or change state from your app |
| `setLoading(names)` / `setAwaiting(on)` | Show placeholders for data still on its way, then draw it in when it arrives |
| `go(screen)` / `back()` | Show another screen, or the previous one |
| `screens` / `currentScreen` / `canGoBack` | The spec's screen names, the visible one, and whether `back()` can move |
| `notify(text)` | Show a short message, as `notify:` does |
| `imagesLoaded()` | A promise that resolves once every requested image has loaded or failed |
| `picture({ pixelRatio?, background?, widen? })` | A promise of a new canvas with the screen as it is now (current state and screen), at 2× by default, on the theme's surface, without hover, focus, popups or messages. When a table scrolls sideways, the picture is drawn wider (up to 2,400 px) so every column shows; `widen: false` keeps the screen's width. Save it with `toBlob()` for a "Save image" button |
| `copyText()` | The screen as plain text, for a "Copy text" button, since nothing on a canvas can be selected: headings and text as lines, fields as `Label: value`, checkboxes as `[x]`, and tables and chart data as tab-separated rows that paste into a spreadsheet as cells. Buttons are left out, and a password is never included |
| `entranceOf(id)` | Where an element's entrance (`enter=`, or its turn under `stagger=true`) was in the last frame: `{ role, progress }`, progress 0 before it starts or while out of sight and 1 at rest; null without one. `sayshape/testing` has it as `ui.entrance(query)` |
| `hiddenWidth()` | How much wider the screen would need to be for nothing to scroll sideways; 0 when nothing does |
| `setTheme(theme)` | Switch themes |
| `find(type)` | All nodes of a type, e.g. `ui.find("button")` |
| `pauseRules()` / `resumeRules()` / `ruleStatus` | Behavior on: stop and restart every rule (a host's Pause button), and how many there are, how many are running and whether they're paused |
| `expose(name?)` | Put the instance on `window` for the console (default `window.sayshape`) |
| `destroy()` | Remove listeners and stop rendering |

## Events

| Event | Payload | When |
|---|---|---|
| `action` | `{ name, value, node }` | An `emit:` action ran |
| `change` | `{ key, value }` | A state value changed |
| `diagnostics` | `Diagnostic[]` | The spec's problems changed, including warnings about the data a layout showed (`sayshape.dataWarnings` holds those alone) |
| `render` | `Metrics` | A frame was painted (node count and timings) |
| `inspect` | `{ node, box }` or `null` | Inspect mode selected something |
| `navigate` | `{ screen, from }` | The visible screen changed |
| `notify` | `{ text }` | A message was shown |
| `rules` | `{ count, running, paused }` | Behavior on: the spec's rules changed, started or stopped, or were paused |

```ts
ui.on("action", ({ name, value }) => {
  if (name === "order") submitOrder(value);
});
```

`reviewLayout(ui.tree)` checks design rules a spec can break while parsing cleanly, as warnings with line numbers: today, a `card` inside a `card` (no card variant is meant as an inner panel; a column or a divider separates parts inside one). The MCP server sends them back with the drawing problems, without holding the interface back, and the playground lists them with the parser's.

## Scenes (experimental, off by default)

A `scene` is a picture or animation the model paints itself from shapes (`rect`, `circle`, `ellipse`, `line`, `path`, `polygon`, `label`, `group`, `define`/`use`, `gradient`), for things no other element shows: a goal celebration, a rabbit hopping, a car on a road. Any prop can be a formula of `t`, the seconds since the scene started, and lines inside a scene can call extra math (`sin`, `cos`, `ease`, `wave`, `random`, `range`, `pick`, …). It is the one place where specs choose their own colors.

Scenes are **off unless you turn them on**, by registering their components from a separate entry point:

```ts
import { sceneComponents } from "sayshape/scene";
const ui = new SayShape(canvas, { components: [...coreComponents, ...sceneComponents] });
```

Leave `sceneComponents` out and scenes are off: `scene` is an unknown element, the scene math isn't available anywhere, and the model guide doesn't mention them. The playground turns them on with `?scene=1` in its address, and the MCP server with `--scene`.

```
scene "The sun rising over hills" w=600 h=300 duration=4 bg="#0B1D3A"
  circle x=300 y={300 - 160*ease(t, 0, 3)} r=40 fill="#FFD166"
  each items={range(3)} as=i
    ellipse x={100 + i*200} y=300 rx=180 ry={70 + 20*i} fill={pick(['#2D6A4F', '#40916C', '#52B788'], i)}
```

Limits: a scene draws at most 2,000 shapes and works through at most 20,000 lines a frame (`MAX_SCENE_SHAPES`, `MAX_SCENE_STEPS`), `range()` makes at most 500 items, and `use` nests at most 8 deep. With reduced motion (or `animate: false`) a scene shows a still of its last moment.

### Pressable shapes

Any shape, `group` or `use` with `on=` can be pressed (click, tap, or Tab to it and press Enter or Space), and runs its actions like a button. Inside the scene's `each`, actions see the item (`on=set:sel:{m.id}`, `on=toggle:m.on`). `selected=` draws a selection outline, `tip=` shows a small tag while it's hovered or focused, and `name=` is what screen readers call it (by default, the words of its labels). Hover, focus and selection are drawn by the engine in theme colors, so a spec writes nothing for them. Props bound to state (`fill={sel == m.id ? 'accent' : 'line'}`) repaint when anything changes that state, inside or outside the scene, with no new spec.

```
state sel='cut' machines=[{id: 'cut', name: 'Cutter', x: 120}, {id: 'weld', name: 'Welder', x: 320}]
scene "Two machines on a line" w=440 h=200
  each items=machines as=m
    group x={m.x} y=100 on=set:sel:{m.id} selected={sel == m.id} tip="{m.name}"
      rect x=-60 y=-50 w=120 h=100 rx=12 fill=raised stroke=line width=2
      label "{m.name}" x=0 y=0 size=20 weight=bold align=center fill=ink
text "Selected: {find(machines, 'id', sel).name}"
```

Hits are exact through the scene's scaling and every move, turn and scale: rectangles, circles, ovals, polygons and filled paths by their outline (filled as the canvas fills them), lines and unfilled paths within a few pixels, labels by their box. Inside the scene's `each`, `key=` keeps focus on the same item when the list changes order. The last drawn wins, and a pressable shape inside a pressable group wins over the group. Pressable shapes are buttons inside the scene's figure for screen readers, with `selected=` read as pressed. Not built: arrow keys between shapes, and tooltips outside the scene's box. Dragging shapes comes with [behavior](#behavior-experimental-off-by-default). The playground's "Factory monitor (scene)" sample (`?scene=1`) puts it together.

`reviewScenes(parsed)` (the drawing check the MCP server sends back with `--scene`) also warns about labels too small to read and pressable shapes too small to tap on a phone, labels too close in color to what's under them in light or dark mode, pressable shapes on top of each other or outside the picture, and a scene whose formulas use `t` but whose `duration` is 0, so it never moves. Small labels come back as one summary and labels with the same contrast problem as one warning, so a scene full of small text can't push the other problems out of the list.

`npm run scene-eval` scores a model on eight interactive-scene requests (`eval/scenes.ts`; `--score <dir>` scores saved answers), `npx playwright test visual/scene.spec.ts` checks the factory monitor in Chrome at five widths and in four themes, and `npm run bench:scene-browser` times scenes of 4 to 500 objects in a real browser.

## Behavior (experimental, off by default)

With `behavior: true`, a spec can have things that change by themselves, and (with scenes) shapes people drag. Both are off unless a host turns them on: without it, `every` is an unknown element, `drag=` is an unknown prop, and the parser's output and the model guide are exactly what they were. Pass the same flag to `languageGuide(registry, { behavior: true })` and `reviewScenes(parsed, { behavior: true })`. The playground turns it on with `?behavior=1`, the MCP server with `--behavior` (for chat apps that draw views; text-only clients don't get it).

**Rules.** `every 1s if={running && left > 0} do=dec:left` runs `do=` on an interval while `if=` holds ([the language](language.md#rules-experimental)). A rule only changes state: it can't emit, navigate, notify, write `screen` or open a dialog, so a spec can't call your app or the model on a timer. Rules start once a spec is complete (never while it streams), stop when it's replaced or the engine is destroyed, and pause, with no catch-up afterwards, while the page is hidden or the canvas is out of sight. A rule's write to something the person is dragging or typing in is skipped. With reduced motion, rules wait until the person first presses or types something. Rules faster than one frame run at one frame (16 ms); when ticks get expensive, the fastest rules are slowed and `onWarning` says so, while slower rules keep their interval. Screen readers hear nothing per tick: the mirror is rebuilt at most once a second while only rules change the screen, and a status (a stepper's value) isn't read out each time. `pauseRules()` and `resumeRules()` give a host a Pause button that works whatever the spec says; the MCP view and the playground show one while a spec has rules.

**Dragging in scenes.** `drag=true` on a `rect`, `circle`, `ellipse`, `label`, `group` or `use` lets people drag it. Its own `x=` and `y=` say what it moves: `x={px}` moves `px`, `x={clamp(u, 40, 560)}` moves `u` between 40 and 560, `x={p.x}` moves an item of the scene's `each`, and any other formula holds that axis still. It stays inside the picture. A press that doesn't move runs its `on=`. Tab reaches it, and arrow keys move it (Home and End too when it moves one way). To screen readers it's a slider when it moves one way, and a "movable" part that says where it is when it moves both ways. On a phone, a shape that moves up or down takes the swipe instead of the page; the drawing check warns when such shapes cover over a third of the picture.

The playground's behavior samples (`?behavior=1`, and `&scene=1` for the last two): a countdown, stock running down with Play and Pause, a falling ball, and a point on a curve.

## Changing a chart's shape

A person can redraw a chart the model drew in another shape by touching it: bars as a line, say. It happens in the engine at once, with the same data: no model call, no new spec, and the app's state doesn't change.

- **The button.** A small, quiet icon button sits in the chart's top right corner, showing the shape drawn now. The title wraps short of it and the plot starts below it, so it never covers the title, legend, values or plot. Beside a title it is no taller than the title's first line and its gap, so a titled chart keeps its height; a chart with no title gains one button's row. On a phone its hit area grows to 44 px and the button sits that much further in, inside the chart. Pressing it opens a short list of the shapes that suit the data, with the one drawn now checked. Choosing one redraws the chart with the usual draw-in (none with reduced motion or `animate: false`). The model's own shape is always in the list. Pressing bars, lines and slices does nothing new, and hover tips work as before.
- **Which shapes.** Only charts written as `bar`, `hbar`, `line`, `area`, `stacked`, `pie` or `donut` get it, and only when more than one shape suits the data (`shapeChoices` in `src/components/chart.ts`): bars always; bars across only where `kind=bar` would draw upright and the rows fit (two choices never look the same); line and area only for items in time order; pie and donut only for one field with no negatives, no `format=percent`, not in time order and at most 6 items; stacked only when the spec wrote it; and only bars and line for a chart with `chart-line`, `chart-rule`, `chart-note` or `chart-band`, so nothing disappears. No button while the data is loading or a spec is streaming, on a chart showing a message, or inside a slide.
- **How long it lasts.** The choice is view state (by element id, like a table's scroll), never app state, and the spec is never edited. It survives state changes, resizing, streaming and edits to other lines; when the chart's own line changes, the new spec wins. When the data changes so the chosen shape no longer suits it, the chart goes back to the model's shape. A chosen shape never adds a warning about the spec. Charts a `report` makes get it too.
- **Keyboard and screen readers.** Tab reaches the button ("Change chart shape", with the shape drawn now as its description); Enter, Space or the arrows open the list, the arrows move, Enter chooses, Escape closes, and focus returns to the button. The list is a menu of `menuitemradio` items, the one drawn now checked. The chart's description and data table always describe the shape drawn.
- **A pie's legend.** Pressing a row of a pie's or donut's legend leaves that slice out: it shrinks away, the others share the whole again, and the total is without it. Its row stays, struck through, to press again, and a line under the legend says how many are hidden. One slice always shows. Only that chart changes: nothing else on the screen follows, app state isn't touched, and the choice goes when the chart's line or its slices change. A chart with `bind=` chooses the item instead, as before. It is on with `changeChartShape` and off without it (`src/components/pie-hide.ts`).
- **Blocks.** One more choice in the same list, for bar charts whose bars are totals of rows: `group(list, 'by', 'field')` summed, or `group(list, 'by')` counted, directly or through `derive` lines and `filter`, `sort` or `take` (`traceGroup` in `src/expr.ts`). It needs one y field, values above 0, at most 500 rows, every bar adding up to its rows, and one bar at least made of two or more; otherwise it isn't offered. Choosing it splits each bar into its rows, each block's area its value, filling the bar exactly (`squarify()`, as the treemap). Bars drawn across grow as thick as a control, so the chart grows taller until another shape is chosen. Blocks too small to see are drawn together as one "+N smaller" block. Each block is named from the whole list, not only the rows a filter kept: by a name field (name, title, item, customer, client, product) or else the text field that best tells rows apart, never dates, months, weeks or mostly repeated values; then by a column of codes ("Ticket 8800"); or "Row 3". Hovering or focusing a block tips its name, value and share of the bar; pressing it shows the same under the chart with **Take out**. Take out is a "what if" for the whole screen: while the row is out, everything that reads the same list (figures, filters, meters, charts, table totals and `derive` lines) works as if it weren't there, and tables keep the row, faded and struck through, out of their totals. It is view state: the list itself never changes, and the app's state, `emit:` values, actions and anything sent to the app still hold every row. One line at the top of the screen says so, "Without Harbor · Put back", read out to screen readers too; several rows can be out at once ("Without Harbor and 2 more · Put all back"). A row a form adds meanwhile counts as usual, and a row the list no longer holds is forgotten. Numbers the spec typed by hand (`stat value="12,400"`) can't follow: only what is worked out from the list does. Take out is offered when the rows are a list in state, directly or through `derive` lines and `filter`, `sort`, `take`, `search` or `slice`. The blocks move apart once, in half a second (at once with reduced motion), then stay still. By keyboard the blocks are one Tab stop; the arrows move between them, Enter or Space presses, and focus moves to Put back at the top after Take out. Screen readers get a button per block, named with its details, and the line under the chart. So that more charts can offer it, the model guide asks for the individual rows, when a model has about 50 or fewer, in state, totalled with `group()` rather than typed (`ROWS_NOT_TOTALS` in `src/prompt.ts`).
- **Saved pictures.** `picture()` draws the chosen shape (blocks too) and any rows taken out, with the line saying so, and never the button, a chosen block's details or the Take out and Put back actions. Copied text says what is left out too.

It is on by default. `changeChartShape: false` turns it off completely: charts draw, hit-test and read to screen readers exactly as they did before the button existed. The framework wrappers pass it in `options` (`{ changeChartShape: false }`), the playground turns it off with `?shapes=0`, and the MCP server with `--no-change-chart-shape` (or `"change-chart-shape": false` in its settings file; the old `--change-chart-shape` is still accepted and does nothing).

## Slides

`deck` and `slide` are ordinary elements, in `coreComponents` like `carousel` or `dialog`, with no flag to turn on and no separate entry point ([the language](language.md#slide-decks)). Import them from `sayshape` with the rest of `coreComponents`.

A slide is the first element whose height doesn't come from what's in it, and the first that draws its children at a size of its own. Two optional hooks on `ComponentDef` make that possible, and any element may use them:

- **`childTransform(box)`** says how an element's children are drawn: the engine lays them out where they are, then paints them through `screen = point * scale + (dx, dy)`. The same map carries their hit regions, the focus ring, the accessibility mirror's rectangles and the inspector's boxes to the screen, and press, drag, wheel and `hitTest` handlers are given the child's own laid-out box with the pointer in the same space. Return `null` (or leave the hook out) and children are drawn as laid out. A slide lays its children out 960 px wide and 540 px tall (`DESIGN_W`, `DESIGN_H`), shrinks tall content to fit (to 60% at the least, `MIN_FIT`) and returns the transform that scales it all to the slide's real width.
- **`theme(theme)`** returns the theme the element and everything inside it is laid out and painted with, made from the screen's. A slide returns a theme with its larger type, spacing, corners and control height (below). Return the same theme to change nothing; the engine remembers the result per theme, so layout reuses its context.

Both hooks are free for every other element: the engine does nothing extra when they're missing.

**The theme's slide tokens.** `Theme.slide` holds `space`, `radius`, `text` and `control` (the same shapes as the theme's own, but larger, because a slide is laid out 960 px wide and then scaled), and `heading`, the size of the opening slide's title (`cover`) and of every other slide's (`slide`). A theme without `slide` isn't broken: the engine scales the theme's own tokens up by 1.6 (headings 2.0 and 1.36 times the display size). `lightTheme` and `darkTheme` (which share the base tokens: body 24, display 52) and the Studio themes (display 54) all set their own; the website's Themes page lists them. Inside a slide the theme also carries `zoom` (how much larger than the screen's its type is), which elements with sizes of their own, such as a stat's figure, scale by; hosts never set it.

**Host options for decks.** `theme.deck` is for hosts: `logo` is an image address (from the page's origin or `imageHosts`) drawn small at the bottom left of every slide, and `square: true` draws slides without their rounded frame, for pictures that fill a page. To save a deck as pages, `picture({ width, state, frame, theme })` draws a copy of the screen at another width, with other state (`{ page: 3 }`) and cut down to the first element `frame` accepts, in another theme: the MCP view saves a PDF or a PowerPoint file this way, a picture of each slide. The options are described in the comment on `picture()` in `src/engine.ts`.

## Images

A spec can name any image URL, and a model writes specs, so SayShape only loads images from your own site (the page's origin) and from hosts you list. Anything else, including `data:` and `javascript:` URLs, is blocked: the `image` shows its description instead, and the console says which host to allow.

```ts
const ui = new SayShape(canvas, {
  components: coreComponents,
  imageHosts: ["cdn.example.com", "*.images.example.com"], // * allows subdomains; https only
});
```

An image can also hold elements laid over the photo, with `shape=` and `zoom=slow` ([Pictures](language.md#pictures)); the engine draws the overlay that keeps them readable, so there is nothing to set up.

Images load with CORS (`crossOrigin="anonymous"`), so their server must send `Access-Control-Allow-Origin` (most image CDNs do). `COMMON_IMAGE_HOSTS` (from `src/images.ts`) lists the sites models know image addresses on, each one serving its own files with CORS headers: pass it as `imageHosts` where a model writes the specs (the engine's own default stays none, and so does `languageGuide`'s). The MCP server and the website's chat page use it; `--image-hosts` replaces it there and `--no-image-hosts` allows none. The playground uses it too, and its "Trail gear" and "Gear finder" samples use real photos from there. The space for each image is kept from its `ratio=` while it loads, so the screen doesn't jump.

## Keyboard

The canvas is focusable. Tab and Shift+Tab move between interactive elements, Enter or Space presses the focused one, and a focus ring is drawn on the canvas. Only the keyboard shows it: a tap or a click never does. A focused `slider` also moves with the arrow keys, Page Up and Page Down, Home and End. A focused `select` or `date-picker` opens with Enter, Space or the up and down arrows; its popup then takes the keys (see [Popups](#popups)). Delete or Backspace clears a focused `date-picker` unless it has `required=true`.

On touch screens, vertical swipes still scroll the page and pinches still zoom, while horizontal drags go to the canvas, so sliders can be dragged.

## Popups

A `select` shows its options, and a `date-picker` its calendar, in a popup: a panel the engine draws on the canvas above everything else, owned by the element that opened it. One can be open at a time.

- **On top.** It's drawn last, and only its own options can be hovered or pressed while it's open. A press anywhere outside it (on the canvas or elsewhere on the page) closes it and does nothing else, so a button underneath isn't pressed by the same click.
- **Keys.** While it's open, keys go to it. In a select's list, up and down move the highlight (skipping unavailable options), Home and End jump to the ends, Page Up and Page Down move a page. In a calendar, the arrows move by a day or a week, Page Up and Page Down by a month, Home and End to the start and end of the week, staying within `min=` and `max=`. Enter or Space chooses, Escape closes, and Tab closes it and moves on. Focus goes back to the field when it closes.
- **Placement.** It opens below the field, or above it when only that fits in the visible part of the window, lining up with the field and staying inside the canvas. A canvas can't draw outside itself, so when the list needs more room than the screen has, the canvas grows while the list is open and shrinks back after.
- **Long lists** show 8 options at a time. They scroll with the wheel, the keyboard (the highlight stays in view), or the arrows at the top and bottom of the list, so every option can be reached by pointer as well as keyboard.
- **Closing.** It also closes when an option is chosen, when the select is hidden, disabled or left with no options, when the canvas loses focus, and when the spec is replaced.
- What's highlighted, how far a list is scrolled and which month a calendar shows belong to the popup, not to state: they're forgotten when it closes. Only choosing changes `bind=`.
- **Opened by a part.** A popup can belong to one part of an element (a chart's change-shape button): that part keeps focus while it's open and gets it back after, and the popup is placed by the part (`PopupSize.anchor`), not the whole element.

## Typing

An `input` field is drawn on the canvas like everything else. While someone types in one, SayShape places a real `<input>` exactly over it, with the field's font and colors and a transparent background, so the browser handles typing, selection, copy and paste, undo, input methods for Chinese, Japanese and Korean, autocorrect, password managers, autofill and the phone keyboard. It's removed when they leave the field.

- Clicking or tapping a field, or reaching it with Tab, starts typing there. Tabbing onto the canvas starts typing in its first element if that's a field.
- Every keystroke writes the field's `bind=`, so filters, counts and greetings update as people type. While an input method is composing, the value is written when the text is finished.
- Enter runs the field's `on=`. Tab and Shift+Tab move to the next or previous element, typing in it if it's a field. Escape stops typing.
- `kind=` picks the input type: `email` and `password` get the right autofill, `number` a number keyboard and a number (or `null`) in state, `search` a search field.
- The `<input>` sits right after the canvas in the page, so Tab from the last element leaves the canvas as it would from any field. It follows the field through scrolling, resizing and layout changes.

A password's value is still state: it reaches your app through `change` events like any form value.

## How it works

```
spec text → parse → tree → layout → boxes → paint → canvas pixels
                               ↑                       │
             state ←── actions ←── pointer / keyboard ─┘
```

1. **Parse** (`src/parser.ts`). Each line becomes a node, and indentation decides its parent. Props are checked against the component definitions, and problems become diagnostics. While streaming, the unfinished last line is ignored.
2. **Layout** (`src/layout.ts`). Each component sets its own height given a position and width. Containers place their children: `column` and `card` stack them, `row` splits the width equally and centers them. The result is a box (`x, y, width, height`) for every element. Layout only needs a text measurer, so it runs without a canvas and is unit-tested.
3. **Paint** (`src/engine.ts`). The boxes are walked in order and each component draws itself with canvas calls, using colors from the theme. Interactive components register their boxes as hit regions while painting.
4. **Input**. A click or key press is matched against the hit regions, the component's actions run, state changes, and the pipeline runs again.

Each stage only reruns when its inputs change: editing the spec re-parses, a state change re-lays out, and hovering only repaints. A typical screen renders in well under a millisecond.

## Debugging

Browser DevTools can't see inside a canvas, so SayShape ships its own tools. All of them are available in the playground and from code.

| Tool | How to use it | What it shows |
|---|---|---|
| Layout boxes | `ui.inspector.setBoxes(true)` | Every box, with its type and size |
| Hit regions | `ui.inspector.setHits(true)` | Exactly what is clickable |
| Inspect mode | `ui.inspector.setInspecting(true)` | Hover to highlight, click to select. The playground jumps to the spec line, and putting the cursor on a spec line selects its element |
| Describe | `ui.inspector.describe(node)` | A node's type, line, props and box |
| Frame capture | `await ui.inspector.captureFrame()` | Every canvas call made in one frame |
| Console | `ui.expose()` | Puts the instance on `window.sayshape`: `sayshape.tree`, `sayshape.boxes`, `sayshape.state.snapshot()`, `sayshape.find("button")` |

To find a bug, first decide which stage it's in:

- **An element is missing or wrong:** check `ui.diagnostics` and `ui.tree` (parse).
- **Wrong position or size:** turn on layout boxes (layout).
- **The box is right but it looks wrong:** capture a frame (paint).
- **A click does nothing:** turn on hit regions (input).

## Theming

Components never use literal colors or sizes. They read design tokens from the theme: `colors`, `space`, `radius`, `font`, `text` sizes and `control` height. The default is the system theme below, and with `theme: "auto"` it follows the page's light or dark mode; the wrappers' `"light"` and `"dark"`, host tokens and the test renderer start from it too (`defaultTheme(dark)`). The earlier Teal look is still exported as `lightTheme` and `darkTheme`: pass one to keep it.

**The system theme.** `systemLightTheme` and `systemDarkTheme` give a clean, native-feeling look:

- **Font:** the device's own interface font. Each platform shows its own (Segoe UI on Windows, Roboto on Android, and so on); nothing is shipped or fetched.
- **Surfaces:** a grey grouped page with white cards; in dark, a black page with `#1C1C1E` cards.
- **Shapes:** continuous corners, pill buttons, native-style switches and segmented controls, and inset grouped lists. Cards, lists and tables are told from the page by light and a soft shadow, not outlines (unless the page is the same color, or `surfaces: "lines"`); `shapes: { depth: "flat" }` brings the outlines back.
- **Colors:** bright system colors, darkened only where text needs 4.5:1, or where a chart series needs 3:1 and needs to stay distinct for color-blind viewers.

The blue is split in two. `accentFill` (`#007AFF`) fills what carries no text: switches, checked boxes, sliders, progress bars and a chart's first series. The deeper `accent` (`#0066CC`) carries text, links and labelled buttons, because white on `#007AFF` reads at only 4:1.

`accentFill` is optional in any theme, and without it those fills use the accent. A rebrand that sets only `accent` drops it. The shapes are named traits in `Theme.shapes` (`corners: "continuous"`, `buttons: "pill"`, `controls: "native"`, `lists: "inset"`, `charts: "shaded"`, `depth: "soft"`), so a host can take any of them into its own theme with `extendTheme`. A theme without a trait draws as the default themes do.

A spec's look line (`look mood=bold type=editorial shape=soft density=airy`, [Look](language.md#look)) lays its choices over whatever theme you pass: it scales your spacing, corners, control height and heading sizes, picks a heading face from a fixed list of font stacks that fall back to system faces (or your own mono), and touches only the accent's gradient end and the shadow. It never brings colors of its own, and Windows Contrast Themes still win over it. `look: false` keeps your theme exactly as it is; `sayshape.look` holds the choices in use.

With `theme: "auto"`, you can override colors from CSS with `--sayshape-*` variables on the canvas or any ancestor:

```css
canvas {
  --sayshape-accent: #6D28D9;
  --sayshape-on-accent: #FFFFFF;
}
```

Charts color their series and pie slices with six categorical tokens, `series1` to `series6` (`--sayshape-series-1` to `--sayshape-series-6` in CSS). `series1` is the same blue as sliders and progress bars (`accentFill`); change only the accent and it follows yours, so a rebranded theme shows none of the default first color. Bars and slices ease from a color to a deeper shade of it, and lines glow a little on dark pages; the shades come from whatever colors you set. For plain colors, `extendTheme(theme, { shapes: { charts: "flat" } })`. The defaults are checked against the card surface in both modes, and the first four stay distinguishable with protanopia and deuteranopia.

Cards and buttons sit on a soft shadow in the `shadow` color (`--sayshape-shadow`), a low-opacity color such as `rgba(16, 24, 40, 0.07)`. Set it to `transparent` for a flat look. An open dialog dims the screen behind it with `scrim` (`--sayshape-scrim`), dark in every theme.

Or build a theme in code:

```ts
import { extendTheme, lightTheme } from "sayshape";

const brand = extendTheme(lightTheme, {
  colors: { accent: "#6D28D9" },
  radius: { md: 6 },
});
ui.setTheme(brand);
```

Cards side by side in a `row` or `grid` keep their own heights unless the spec writes `stretch=true`. A host that wants the earlier look, where they always shared a height, sets `stretchCards: true` on its theme (`extendTheme(lightTheme, { stretchCards: true })`); a spec's `stretch=false` still wins.

To match the page around the interface, `themeFromTokens({ background, surface, text, textSecondary, border, accent, radius, fontFamily, fontSize, series })` turns the host's own tokens into a theme (the wrappers' `theme` takes the same object); see [Host tokens](integration/web-component.md#host-tokens).

### Trying styles in the playground

The playground's **Appearance** button opens a small panel for previewing the current screen in another style, and copying the setup into your app. It only changes the playground's theme, through `ui.setTheme`: the spec, state, selections and any open list or calendar stay as they are, and no model is asked again.

- **Style:** System (SayShape's default), Teal, Purple, Blue or Neutral, each with matching light and dark colors. Neutral is grey, with firmer field and divider lines so controls stand out. Studio and System switch to those themes whole, with their own font, corners and shapes.
- **Mode:** Light, Dark, or System, which follows the operating system as it changes. The page around the canvas follows too.
- **Accent color:** a color picker and a hex field (`#rgb` or `#rrggbb`; half-typed or invalid values aren't applied). SayShape uses the accent as text and strokes and as the fill behind button labels, so a color that's too close to the background is darkened (light mode) or lightened (dark mode) just enough to reach 4.5:1 contrast, and the panel says what it shows instead. The color you asked for is kept, so each mode adjusts it on its own. The label color on the accent is picked automatically. **Reset color** goes back to the style's accent; **Reset appearance** goes back to SayShape's default.
- **Copy theme code** copies TypeScript that recreates what you see with `extendTheme`, `lightTheme`, `darkTheme` and `ui.setTheme`, using the colors actually shown (after any adjustment). For Light or Dark it sets one theme; for System it exports both and a `followSystemAppearance(ui)` function that returns a cleanup. If the clipboard isn't available, the code appears in a box to copy by hand.
- The choice is saved in your browser (`localStorage`, key `sayshape-playground-appearance:v1`): the style, the mode and the accent you asked for, nothing else.

The color styles change colors only, and Studio and System change tokens only, through the same theme every component reads; they're a playground feature, not part of the SayShape language, so models still can't choose colors. Teal, Purple and Blue keep SayShape's default field and divider lines, which are lighter than the 3:1 that WCAG asks of control boundaries; Neutral meets it.

### Brand colors

A host can give a brand color, or a list of up to six, instead of picking colors by hand: the first becomes the accent and the first chart series, the others the next series, series the list doesn't cover are worked out from the first, and every color is adjusted for light and dark so it stays readable. It is a host setting, never part of a spec, so models still can't choose colors (scenes are the one exception). The MCP server takes `--accent` or `--colors`, and a `colors` argument on `show_interface` when the person names colors; the code that works the colors out (`resolveTheme`, `deriveSeries`, in `playground/appearance/`) isn't exported from `sayshape`, so an app that embeds the engine sets the same tokens with `extendTheme`. The website's [Themes](https://sayshape.dev/docs/integration/themes#brand-colors) page explains what each color becomes, with an example, [`mcp/README.md`](../mcp/README.md) lists the options, and [Check that models keep the colors](model.md#check-that-models-keep-the-colors) describes `npm run colors-eval`.

## Accessibility

A canvas is one picture to assistive technology, so SayShape keeps a hidden **accessibility mirror** beside it: an invisible DOM element over each element it draws, with a role, a name and a state, kept in step as the screen changes. Screen readers, keyboards and phones' touch exploration work through it.

- **Every element describes itself**: buttons, links, checkboxes, switches, radios (grouped by `bind=`), sliders and steppers with their values, text fields with what's typed, headings, images by their description, lists, tabs, breadcrumbs, pagination, tables with headers and sort order, and select and date-picker as comboboxes whose open list reads the highlighted option.
- **Charts have text alternatives**: a summary worked out from the data ("3 items. Highest: Mar, $1,600. Lowest: Feb, $900.") and the numbers as a table.
- **Keyboard**: Tab moves through everything you can press, Enter and Space press, arrows work inside sliders, selects, date pickers, tables and segmented controls, Escape closes popups. DOM focus follows, so screen readers announce where you are.
- **Announcements**: `notify:` messages, new screens, and "Ready" once a streamed screen has arrived (the interface is marked busy while it streams or data loads).
- **Names**: controls are named by their quoted text, or by the text just above them; `label=` names a segmented control, a rating or a meaningful icon. The model guide asks for labels and chart titles.
- **Beyond screen readers**: text, focus and control-outline colors meet WCAG AA contrast in light and dark; Windows Contrast Themes (forced colors) redraw everything in the person's own colors; reduced motion turns animation off; small targets are at least 24 px tall; longer `notify:` messages stay up longer.

```js
canvas.setAttribute("aria-label", "Trip planner");                        // what the whole interface is called
const sayshape = new SayShape(canvas, { components: coreComponents });   // the mirror is on by default
// new SayShape(canvas, { components: coreComponents, accessibility: "off" }) turns it off
```

In tests, `render(spec).accessibility()` shows the screen as a screen reader gets it, `ui.announcements` what it was told, and `ui.mirror` sends a screen reader's actions; the visual suite runs [axe](https://github.com/dequelabs/axe-core) on every sample. Automated checks can't prove WCAG conformance on their own: [`docs/accessibility-testing.md`](accessibility-testing.md) is a short manual pass with VoiceOver and NVDA to run before claiming it.

## Selectable text

A canvas has no text to select, so the engine keeps a second invisible layer beside the accessibility mirror: one transparent real text node per drawn line of `text`, `stat` and `table`, at the same position, font and size. Dragging with a mouse or pen selects those words, Ctrl/Cmd+C copies them (a table selection copies one row per line, cells separated by tabs), and the browser's find (Ctrl/Cmd+F) reaches them. With nothing selected, Ctrl/Cmd+C still copies the whole screen through `copyText()`. The layer is marked `aria-hidden` (screen readers use the mirror), is rebuilt only once drawing has been still for a moment and only when the lines changed, holds only what is in view (a long table creates nodes for visible rows), and leaves out hidden, inactive and covered text. A plain click on selectable text still presses the card, row or link under it; only a drag selects. Double-click selects the word under the pointer, triple-click the whole drawn block (a paragraph's wrapped lines, or one table cell), and Shift+click moves the end of the current selection to the click. On text inside something pressable (a card with `on=`, a table that selects rows, a link) the click stays a click: it runs its action each time and never selects a word; dragging still selects there. The canvas stays the only thing that draws.

```js
const sayshape = new SayShape(canvas, { components: coreComponents });   // the layer is on by default
// new SayShape(canvas, { components: coreComponents, selectText: false }) leaves it out: no extra DOM
// new SayShape(canvas, { components: coreComponents, selectTouch: true }) lets a long press select on touch screens
```

`sayshape-mcp --no-select-text` does the same for the MCP view. In tests, `render(spec).textLayer` lists the lines (`lines`, `builds`, `selection`), `settle()` builds it now and `dragText(from, to)` selects. ### Touch

Touch selection is **off by default for now** (`TOUCH_SELECT_DEFAULT` in `src/text-layer/host.ts`, one line to change) because the browser's own long-press selection can't be reproduced by emulation and has not yet been checked on real phones (the checklist is `docs/plans/selectable-text/touch-checklist.md`). Turn it on with `selectTouch: true` (`sayshape-mcp --select-touch`; `--no-select-touch` says off explicitly). Mouse and pen selection are not affected either way.

On, and only where touch is the main pointer (`(pointer: coarse)`), the words of the layer take touches, so the platform's own long press works on them: it selects the word, shows its handles and Copy menu, and the person drags the handles. The layer replays what the canvas would have got: a tap becomes one press and release on the canvas (so a pressable card, row or link runs once; a tap on plain text clears a selection and does nothing else); a long press (500 ms) is the platform's and presses nothing; a swipe that starts on words is replayed from where the finger went down, so the page and scrolling elements scroll and table drags work as before; a second finger (pinch) presses nothing. The layer's words use the canvas's `touch-action`, and the engine's own touch handling is attached to the layer too. Copying a table selection gives tab-separated cells on touch, as with the mouse.

Not covered: chart labels, scenes and slides.

## What stays stable

From 1.0, these change only in a major release: the spec language (elements, props, actions, expressions and their functions), the `SayShape` class with its options, methods and events, the names exported by `sayshape`, `sayshape/model`, `sayshape/testing` and the framework wrappers, and the shape of host tokens and themes.

Not covered yet, and free to change in a minor release:

- **Writing your own elements.** `ComponentDef` and the contexts it is given (`LayoutContext`, `PaintContext`, `PressContext`, `DragContext`, the semantics types) are exported so an element can be written outside this repository, but they follow the engine's internals.
- **Everything marked experimental**: [scenes](#scenes-experimental-off-by-default), [behavior](#behavior-experimental-off-by-default), `sayshape/device`, and the model guide's opt-in modes and profiles.
