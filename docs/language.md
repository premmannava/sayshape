# The SayShape language

## Elements

One element per line: its type, optional quoted text, then `name=value` props.

```
button "Save changes" variant=secondary on=emit:save
```

Prop values can be bare (`variant=secondary`), quoted (`label="Water (L)"`) or an expression (`value={price * qty}`). Quotes can be escaped with a backslash, and `\n` is a line break. A quoted value is always text, in props and on `state` lines alike: `value="56"` is the text 56, so `{q == '56'}` matches it, and `state zip="02139"` keeps its leading zero. Bare `56`, `true` and `false` are a number and booleans; a boolean prop reads `"false"` as false either way.

## Nesting

Indent children under a container. Two spaces is the convention; tabs count as two spaces.

```
card
  text "Your order" style=title
  row
    button "Cancel" variant=secondary
    button "Pay"
```

## State

Declare state on unindented `state` lines, usually at the top. Values are numbers, `true`/`false`, `null`, text, lists `[…]` and records `{name: value}`.

```
state qty=2 price=24 gift=false name="Ada"
state todos=[{text: "Pack water", done: false}, {text: "Snacks", done: true}]
```

A value must fit on one line, however long, so a streamed spec can render line by line. Lists and records hold data only: they're parsed, never run, and are limited to 20 levels deep and 10,000 values. Data your app passes in with `state.set` may hold up to 1,000,000 values (each row and field counts).

State declared in a spec only sets the starting value. A value the user has already changed is kept when the spec is re-parsed with the same declaration (while streaming, or after an edit elsewhere). When a new spec declares a different starting value, such as a refined screen with new data, the new value replaces the old one. Values your app set itself are never replaced by a declaration. Your app can supply data too, with `ui.state.set("products", rows)` ([Lists](#lists)).

## Derived values

A `derive` line works a value out from state and keeps it up to date, so a total, a filtered list or a chart's data is written once and every element reads the same thing:

```
state quantity=2 price=350 taxRate=0.08
derive subtotal={quantity * price}
derive tax={subtotal * taxRate}
derive total={subtotal + tax}
stat label="Total" value={total}
```

- **Grammar.** `derive name={expression}`, unindented, at the top level of the spec; several pairs may share a line, as with `state`. A line with one derived value may leave out the braces, as models often do: `derive order=find(orders, 'id', picked)` and `derive byCat=sort(group(spend, 'cat', 'amt'), 'amt', 'desc')` both work. A fixed value (`derive b=5`) still gets a warning to use `state` instead. The expression is the same safe kind as everywhere else in SayShape, with the same functions; there are no functions of your own, callbacks or side effects.
- **Reading.** A derived name reads like state, in text, props, `if=`, `items=` and other `derive` lines. Its expression can read state, data your app sets with `ui.state.set`, and other derived values.
- **Order.** Declarations can come in any order: a value is worked out from whatever it reads, wherever that's declared. While a spec streams in, a value whose inputs haven't arrived yet shows as nothing (—) until they do.
- **Updates.** A value is worked out the first time it's read and kept until something it reads changes, directly or through other derived values; then it's worked out again the next time it's read. Changes to state it doesn't read leave it alone, and a render reads each value at most once per change.
- **Failures.** If a value can't be worked out (it reads an item that's gone, say), it's nothing (—), never the last good result, and so is everything derived from it. The reason is reported once through `onWarning`, and the value comes back when what it reads is fixed.
- **Read-only.** Derived values aren't state. `bind=` and actions (`set:`, `inc:`, `toggle:`, `add:`, `remove:`, `clear:`) can't change one, nor items of a derived list (`each items=open` with `bind=t.done`): the parser reports it, and the engine refuses with a warning. `ui.state.set` throws a `DerivedWriteError`. To let people change items, loop over the list in state and hide items with `if=`. `ui.state.snapshot()` holds state only; `ui.state.derivedSnapshot()` has the derived values.
- **Problems the parser reports**, each skipping only that value: an expression not in braces or with a syntax error, a name used twice, a name that's already state, a name expressions can't read (`__proto__`, `constructor`, `prototype`) or the engine uses (`screen`), a name nothing defines, and cycles, direct (`derive x={x + 1}`) or through others (`p` → `q` → `p`), which are left out with the loop named. A spec can derive at most 200 values.
- Lists that derived values hold are new, frozen lists: filtering or sorting never changes the list in state.

## Look

One line, written first, chooses how the whole interface looks, so two answers don't have to look the same:

```
look mood=bold type=editorial shape=soft density=airy
card
  text "Yosemite weekend" style=title
  text "Two days, three hikers, one long trail." tone=muted
  button "Plan it" on=emit:plan
```

Every prop takes one named option, and leaving a prop out (or writing `default`) keeps the app's own look:

| Prop | Options | What changes |
|---|---|---|
| `mood` | `quiet`, `bold` | How the app's accent is used. `quiet`: the accent alone, flat, and no shadows. `bold`: the accent as a gradient toward a deeper (or, with dark text on the accent, lighter) mix with the theme's own ink or surface, and deeper shadows. A theme that already has a gradient keeps its own. Where it shows: a primary `button`, `progress tone=accent`, and `card variant=hero`, whose wash becomes a clear gradient (its muted and toned text moves toward the ink color to stay readable); other cards stay as they are. |
| `type` | `editorial`, `classic`, `technical`, `system` | The typefaces. `editorial`: serif headings (`text style=title` and `display`), a step larger, over the app's text face. `classic`: serif headings and text. `technical`: the app's monospaced face for headings. `system`: the device's own interface font (San Francisco, Segoe UI, Roboto) for everything, for native-looking widgets: `look type=system` then `text "72°" style=display weight=light`. |
| `shape` | `sharp`, `soft`, `round` | Corner radii: about a third, one and a half times, or a little over twice the app's. |
| `density` | `compact`, `airy` | Spacing (three quarters, or 1.35 times the app's) and control height (0.9 or 1.1 times, never under 28 px). |

- **Never colors, fonts or sizes.** The options are roles, like `tone=` and `variant=`. Colors still come only from the app (its theme, brand colors, the MCP `colors` argument); `mood` only changes how the theme's own accent and shadow are used. Fonts come from a fixed list of stacks of faces the app may already have loaded, each ending in a system face (`Georgia, serif`, the app's own monospaced stack), so nothing a spec says makes the engine fetch a font. Sizes are worked out from the app's own, so a compact app stays compact.
- **Readable whatever is chosen.** Every option keeps the contrast checks the themes pass (`test/a11y/beyond.test.ts`), in light, dark and the Studio themes. In a forced-colors mode (Windows Contrast Themes) the person's system colors still win over any look.
- **First, unindented, once.** Write it before the first element, so the screen draws in its look from the start; `state` and `derive` lines may come before it. A look line after an element still applies to the whole interface, from the next layout after it arrives, with a warning to move it up: while streaming, what was already drawn changes its look when it arrives. An indented look line is ignored with a warning, and so is a second one (the first is kept).
- **Problems the parser reports**, each a warning that keeps the rest of the line: a prop that isn't one of these four (a color, font or size prop is told that a look never sets them), an option that isn't one of its choices, a value or an expression, and quoted text.
- **Hosts can turn it off.** With the engine's `look: false` (`render(spec, { look: false })`, `parse(…, { look: false })`), a look line is ignored with a warning and the app's look stays. A host's own element named `look` keeps its line. The model guide explains the line only with `GuideOptions.look`.
- **Inside slides**, `density`, `shape` and `type`'s sizes don't apply (a slide has its own design size); `mood` and `type`'s faces do. Slide headings keep the text face.

## Expressions

Anything inside `{…}` is evaluated against state.

```
state qty=2 price=24 gift=true
text "Total: ${qty * price + (gift ? 4 : 0)}"
stat label="Each" value={round(price / 3, 2)}
```

- Operators: `+ - * / %`, `== != < <= > >=`, `&& || !`, and `a ? b : c`
- Text joins with `+`: `{'$' + price}` (use single quotes inside a quoted prop)
- Functions: `min`, `max`, `round(n, digits)`, `floor`, `ceil`, `abs`, `pow(base, power)`, `fixed(n, digits)`, and the list and formatting functions in [Lists](#lists)
- `pow` covers compound growth and loan payments: `{round(amount * r * pow(1 + r, n) / (pow(1 + r, n) - 1), 2)}`. A result too large to show, or with no real answer like `pow(-8, 0.5)`, shows as `—`
- Fields and items: `{order.city}`, `{cart[0].price}`, `{todos.length}`
- Words inside `{…}` are state names, so quote text: `{done ? 'Packed' : 'To pack'}`
- There is no assignment, no calling methods and no global access, and `__proto__`, `constructor` and `prototype` can't be read. Anything that can't be read shows as `—` rather than guessing, and the parser warns about names nothing defines.

## Actions

Interactive elements run actions from their `on=` prop.

| Action | Effect |
|---|---|
| `inc:key` or `inc:key:by` | Add 1 (or `by`) |
| `dec:key` or `dec:key:by` | Subtract 1 (or `by`), never below 0 |
| `toggle:key` | Flip true/false |
| `set:key:value` | Set a literal, or an expression: `set:total:{a + b}` |
| `emit:name` or `emit:name:value` | Tell the host app what the user chose |
| `go:screen` | Show another screen ([Screens](#screens)) |
| `back` | Return to the previous screen |
| `notify:'message'` | Show a short message for a few seconds; it can include `{expressions}` |
| `open:https://…` | Open a web address in a new tab; https only, no username or password, and it leaves the chat. A `link` takes `href=` for the same thing |
| `add:list:value` | Add an item to the end of a list: `add:todos:{text: 'Map', done: false}` |
| `remove:t` or `remove:list:index` | Remove the current item inside `each`, or the item at a position |
| `clear:list` | Empty a list |

The key of `inc`, `dec`, `toggle` and `set` can be a path into data, like `toggle:t.done` ([Lists](#lists)). A quoted value is text: `set:msg:'Hi there'`.

Removing a row or clearing a list shows a short message with an Undo, drawn by the engine; there is nothing to write for it. With a `notify:` in the same `on=`, that text is the message. There is no Undo when the same `on=` also has `emit:` or `open:`.

`remove:t` inside an `each` over a filtered or sorted list removes the item from the list in state it came from, since `filter`, `sort`, `search`, `take` and `slice` keep the items themselves:

```sayshape
state tasks=[{text: "Pay rent", done: true}, {text: "Call Sam", done: false}]
each items={sort(filter(tasks, 'done'), 'text')} as=t
  button "Delete {t.text}" on=remove:t
```

Items made by `extend`, `map`, `rank` or `group` are new, in no list in state, so `remove:t` on one does nothing and warns: remove from the source list instead.

Run several in order with `;`:

```
state qty=2 placed=false
button "Place order" on="set:placed:true;emit:order:{qty}"
```

`emit` is how a generated screen talks back to your app, for example to send the user's choice to the model for the next step.

Passwords stay in the interface. Hosts share state with `SayShape.shareableState()`, where whatever an `input kind=password` holds reads `"[hidden]"`, and an emitted record or list has it hidden too. A spec sends a password only by naming it as the whole value (`emit:login:{pw}`); that is deliberate and discouraged.

`notify` shows a message at the bottom of the visible area, drawn by the engine in the theme's colors, and fires a `notify` event so your app can also announce it. Quote the message when it has spaces or `;`:

```
button "Add to cart" on="inc:items;notify:'Added. {items} in your cart'"
```

## Lists

`each` repeats what's indented under it once per item of a list. It has no look of its own: the copies sit in the container around it, so `each` inside a `row`, `grid`, `list` or `tabs` makes one cell, row or tab per item.

```
state todos=[{text: "Pack water", done: true}, {text: "Charge headlamp", done: false}]
card
  text "{count(todos, 'done')} of {len(todos)} packed" tone=muted
  each items=todos as=t
    row
      check "{t.text}" bind=t.done
      button "Remove" variant=secondary on=remove:t
  button "Add snacks" on="add:todos:{text: 'Snacks', done: false}"
```

| Prop | Meaning |
|---|---|
| `items` | The list: a state name, a field (`o.lines`) or an `{expression}` |
| `as` | Name of the current item inside (default `item`) |
| `index` | Name of its position, from 0 |
| `key` | A value unique to each item, like `{t.id}`, so focus stays with the item when the list changes (default: the position) |

- **Reading:** `{t.text}` inside the `each`. A loop variable only exists inside its `each`; using it outside is a warning.
- **Changing an item:** `bind=t.done`, `toggle:t.done`, `inc:item.qty`. This works only when `items=` names a list in state, not a computed one. Changes never edit data in place: the whole list is replaced, so the `change` event reports it (`todos`) and your app can save it.
- **Changing the list:** `add`, `remove` and `clear` (see [Actions](#actions)).
- **Lists in lists:** put an `each` inside an `each`, as in `each items=o.lines as=line`. Inner items can read outer ones.
- **Limits:** at most 500 items per `each`, and 10,000 repeated elements per screen however lists nest. Past either, the rest are left out with a warning.

List functions, for computing instead of typing numbers:

| Function | Result |
|---|---|
| `len(list)` | Number of items |
| `count(list, 'done')` | Items whose field is true |
| `sum(list)`, `sum(list, 'price')`, `sum(list, 'price', 'qty')` | Total of the items, of a field, or of two fields multiplied per item (cart totals). Blank values (a missing field, `null` or empty text) are skipped, and `avg` divides by the values it counted; when every value is blank the total is —. Text that `num()` reads (`"$390"`, `"1,200"`, `"12"`) counts as its number; anything else (other text, `true`/`false`) is skipped too, and a warning on the line says how many values weren't numbers (`12 of 200 "amount" values aren't numbers`). Nothing is ever joined as text, and an empty list totals 0. `avg`, `min` and `max` of a field, and `min(list)`/`max(list)`, work the same way |
| `avg(list, 'field')` | Average |
| `join(list)`, `join(list, 'name', ' / ')` | Text listing the items or a field |
| `includes(list, value)`, `includes(text, part)` | Whether a value is in the list, or text holds other text, matching case: `contains()` is the one that ignores it |
| `min(list)`, `max(list)`, `min(list, 'price')`, `max(list, 'price')` | Smallest and largest, of the items or of a field |
| `count(list, 'cat', 'Gas')` | Items whose field equals a value, or any value in a list: `count(list, 'region', shown)` |
| `filter(list, 'done')`, `filter(list, 'cat', 'Gas')`, `filter(list, 'region', shown)`, `filter(list, 'date', period)`, `filter(list, 'price', {to: budget})` | The items whose field is true, equals a value, is any value in a list (a multi-select's; an empty list keeps none), or is within a `{from, to}` range (a date range's, or numbers; both ends included, an empty end open), as a list |
| `find(list, 'id', picked)` | The first item whose field equals a value, or `null`: `{find(rooms, 'id', room).rate}` |
| `search(list, 'name', query)` | Items whose field contains some text, ignoring case (all of them for empty text) |
| `sort(list, 'price')`, `sort(list, 'price', 'desc')`, `sort(list)` | The list in order, by a field or by value |
| `take(list, 3)` | The first items |
| `slice(list, 10, 20)`, `slice(name, 0, 1)` | Items (or characters) from a start up to, not including, an end, counting from 0: one page of a `pagination` is `slice(rows, (page - 1) * 10, page * 10)` |
| `pluck(list, 'revenue')` | One field of every item, as a list (`null` where it's missing), e.g. for a stat's `spark=` |
| `extend(list, 'q', {total: q.price * q.qty})` | The list with new fields worked out for every item, kept next to the item's own (a field with the same name replaces it, where it was). `q` names the current item, only inside the braces; everything else there means state or a derived value as usual, so `{expected: q.premium + claims * min(q.deductible, claimSize)}` follows `claims` when it changes. The item name must be a plain word in quotes that no state or derived name uses (reported by the parser), and the third argument must be a record written out in braces. The new fields can't read each other: chain a second `extend` for that. An item that isn't a record is an error naming it, as is an expression that fails for one (`extend(): item 4: No field "price"`). The result is new records, so `bind=` into them can't write back, like `group()` |
| `range(5)`, `range(1, years + 1)` | Whole numbers from a start (0 if left out) up to, not including, the end, like `slice()`: `[0, 1, 2, 3, 4]`, then 1 to `years`. An end before the start gives an empty list; anything but numbers is an error. In a scene, `range()` keeps its own rule (at most 500 items, never an error) |
| `map(list, 'y', {year: y, total: save * y})`, `map(range(4), 'n', n * n)` | One value per item, worked out by the last argument with the item named as in `extend()` (a plain word in quotes, only inside that argument; nesting is fine). The value can be a record, a number, text or a list. Not a list gives nothing (—), and a failing item is named (`map(): item 2: …`). The result is new values, so like `extend()` it can be shown, charted, totalled and filtered, but not written back to |
| `rank(list, 'score', 'desc')` | The list in its own order with a `rank` field on each item: 1 for the best, items that tie share a rank (1, 1, 3), and items whose field isn't a number get `null`. `'asc'` (the default, as in `sort()`) makes the smallest 1. Use `sort()` to put the list in order |
| `first(list)`, `last(list)` | The first or last item, or nothing for an empty list: `first(sort(sales, 'revenue', 'desc')).month` is the best month |
| `group(list, 'region')`, `group(list, 'region', 'revenue')`, `group(list, 'region', 'revenue', 'avg')` | Totals per category: one record per region, in the order each first appears, with `count` (how many items) and, given a field, its total under the field's own name: `[{region: "West", count: 12, revenue: 48200}, …]`. A fourth argument works out `'avg'`, `'min'` or `'max'` instead. Totals follow `sum()`'s rules (blanks skipped; a group whose values are all blank has no total, —); `count` is always how many items the group has. Values group as they are (`"US"` and `"USA"` are two groups), and items without the field share a `null` group. The groups are new, read-only records |

A value for every item, and a ranking, take two short derive lines, whatever the list's length:

```sayshape
state claims=2 quotes=[{carrier: "Acme", premium: 1000, deductible: 250}, {carrier: "Bolt", premium: 900, deductible: 1000}]
derive rows={extend(quotes, 'q', {expected: q.premium + claims * min(q.deductible, 500)})}
derive ranked={rank(rows, 'expected')}
table "Quotes" items=ranked
  table-column field=carrier
  table-column field=expected
  table-column field=rank
```

A list from a formula, like a loan's yearly balance, is a `map()` over a `range()`:

```sayshape
state loan=200000 rate=5 years=10
derive plan={map(range(1, years + 1), 'y', {year: y, balance: round(loan * pow(1 + rate / 100, y))})}
chart "Balance" kind=line items=plan x=year y=balance format=money
```

`range()` and `map()` make at most 2,000 items per list, and 10,000 in one expression however they nest; past that the value can't be worked out, and is reported like any failing `derive`.

**Currencies.** `format=money` and `money(n)` are US dollars. For another currency, give its code: `format=EUR` on any element with a `format=` that takes `money` (`table-column`, `chart`, `board`, `tree`, `compare-row`, `meter`), `money(n, 'EUR')` in text, and `currency=EUR` on a `report`. A spec that shows exactly one other currency's sign or code (`€`, `£`, `₹`, `₩`, `¥`, `INR`…), and no `$` anywhere, means that one: its `format=money` and `money(n)` are read in it, so euro amounts never show as dollars. The codes accepted are in `src/currency.ts`; amounts are written the US English way (`€1,200.50`, `₹125,000`).

They combine: `{money(sum(filter(tx, 'cat', 'Gas'), 'amount'))}`, `{take(sort(runners, 'miles', 'desc'), 3)}`. There are no methods or template strings: `rows.slice(0, 5)` is written `slice(rows, 0, 5)`, and text with values in it goes in quotes without braces around it (`value="${total}K"`, not `value={"${total}K"}`, which is reported because its braces would show as they are), and a function given more arguments than it takes is reported rather than silently ignoring the extras. Use them for counts and totals, and for the lists people work with: items of a filtered, sorted or searched list keep their place in state, so `bind=t.done` inside `each items=shown` (with `derive shown={filter(tasks, 'owner', owner)}`) ticks the task in `tasks`, and totals worked out from `tasks` follow. To hide items without a derived list, put `if=` on the `each` or on the repeated element. On the `each`, `if=` is read per item, with the item in scope: `each items=tasks as=t if={owner == 'All' || t.owner == owner}`.

Formatting, for text people read:

| Function | Result |
|---|---|
| `money(2400)`, `money(-84.1)`, `money(n, 'EUR')`, `money(2275.44, 0)`, `money(n, 'EUR', 0)` | `$2,400.00`, `-$84.10`, `€…`, `$2,275`, `€…` with no cents |
| `number(37000)`, `number(n, 2)` | `37,000`; always two decimals |
| `compact(12345678)`, `compact(n, 'USD')` | `12.3M`, `$12.3M`: big figures in small spaces, like a `stat`. Keeps 3 significant digits or 1 decimal, whichever says more: `compact(1240000)` is `1.24M` |
| `plural(n, 'item')`, `plural(n, 'child', 'children')` | `1 item`, `3 items`, `2 children` |
| `lower(text)`, `upper(text)`, `trim(text)` | Text in lower or upper case, or without spaces at the ends |

Reading values, for data from an app that holds numbers and dates as text. Nothing is guessed: what can't be read for certain is blank (`null`):

| Function | Result |
|---|---|
| `num('$36,626')`, `num('USD 8309')`, `num('45%')`, `num('53.2 km')`, `num('₹1,25,000')`, `num('(1,200)')` | `36626`, `8309`, `45`, `53.2`, `125000`, `-1200`: a currency mark or code, thousands commas (also grouped as lakhs and crores), a percent sign or a unit after the number, and brackets for minus. Blank, or anything else, is blank |
| `num('12,5', 'comma')` | `12.5`: a decimal comma, with points or spaces between thousands, only when asked. Without `'comma'`, `"12,5"` is blank |
| `num('2:55', 'time')`, `num('1h 30m', 'time')`, `num('145 min', 'time')` | `175`, `90`, `145`: a length of time in minutes, as hours:minutes, hours and minutes in words (`2h`, `170m`) or a plain number of minutes. Three parts (`1:05:00`) or minutes above 59 after the colon are blank. Without `'time'`, `"2:55"` and `"1h 30m"` are blank and a warning on the line says to use `num(v, 'time')`; totals and charts never read times by themselves |
| `date('9 Jan 2026')`, `date('Jan 9, 2026')`, `date('2026/8/11')` | `2026-01-09`, `2026-01-09`, `2026-08-11`: dates as `YYYY-MM-DD`, the form every date in SayShape takes |
| `date('01/14/2026')`, `date(v, 'mdy')`, `date(v, 'dmy')` | A day/month date is read only when one reading is impossible (a part above 12, or both parts the same), or with its order. `date('03/04/2026')` is blank, with a warning naming the argument to add |
| `month(d)`, `quarter(d)`, `year(d)` | `'2026-01'`, `'2026 Q1'`, `2026` for anything `date()` reads: months and quarters as text that sorts and groups in order |
| `tidy(text)` | `'Liberty Mutual'` for `'liberty  mutual '`: spaces tidied and each word capitalized, so names written differently group together |

Text checks, true or false, for `error=`, `required=`, `disabled=` and `if=`. They take a check by name, never a pattern, and null or empty text is always false:

| Function | Result |
|---|---|
| `has(pw, 'digit')`, `'upper'`, `'lower'`, `'symbol'`, `'space'` | Whether the text has at least one such character, in any script (`É`, `Ω` and `ß` are letters; `٣` is a digit) |
| `is(v, 'email')`, `'url'`, `'phone'`, `'us-zip'`, `'postcode'`, `'number'`, `'date'` | Whether the whole text, spaces around it aside, is one: an email by `input kind=email`'s rule, an `http` or `https` address, 7 to 15 digits with spaces, dashes, dots, brackets and a leading `+`, a US ZIP code (`85004` or `85004-1234`; `'zip'` is the same check), a postal code of any of 16 countries (US, CA, GB, IE, DE, FR, ES, IT, NL, IN, AU, JP, CN, SG, BR, MX), or of one with `is(v, 'postcode', 'GB')`, a number by `input kind=number`'s rule (`12.5`, `1,234.5`, `12,5` or `1.234,5`; one comma before three digits is a thousands separator), a real `YYYY-MM-DD` date. A check or country that doesn't exist is reported, naming the ones that do |
| `contains(text, part)`, `starts(text, part)`, `ends(text, part)` | Whether the text holds, starts with or ends with the part, ignoring case; `'case'` as a third argument matches case. An empty part is in any text |

```sayshape
state pw="" sent=0
derive strong={len(pw) >= 8 && has(pw, 'upper') && has(pw, 'digit')}
input "Password" bind=pw kind=password error="{strong ? '' : 'At least 8 characters, a capital and a digit'}"
button "Sign up" disabled={!strong} on=inc:sent
```

Numbers and money are formatted in US English for now.

Your app can pass its own data, which is copied into plain, frozen SayShape data (functions, class instances and cycles are refused with a clear error):

```ts
ui.state.set("products", await fetchProducts());
ui.on("change", ({ key, value }) => { if (key === "cart") saveCart(value); });
```

While data is on its way, name it with `setLoading`. Elements that read it, directly or through `derive` lines, draw a placeholder shaped like themselves (bars or a line for a chart, rows under the real header for a table, the label and a bar for a stat) with a soft highlight sweeping over them, instead of an empty state. When the data arrives they draw in: bars grow, lines run in from the left, pies sweep round, rows slide in and stat figures count up. With reduced motion, placeholders are still and the data simply appears.

```ts
ui.setLoading(["products"]);            // before or after setSpec
ui.state.set("products", await fetchProducts());
ui.setLoading([]);                      // whatever is still loading; [] when all is here
```

`setAwaiting(true)` treats every name an element reads that has no value yet as loading. Use it while a spec streams in and you don't yet know which names you'll fill; turn it off when you do.

With the engine option `streamPlaceholders: true`, the engine does this itself from `beginStream()` to `endStream()`, which suits a spec written layout first, data last ([Layout first while streaming](model.md#layout-first-while-streaming)): until the line that declares a name arrives, elements that read it draw placeholders, and the "isn't state" warning for it waits until the stream ends. Off by default.

### Charts

`chart` draws a list of records as bars, lines, a pie or a donut, and redraws whenever the list changes, from state, the screen's own controls or the host:

```
state sales=[{month: "Jan", revenue: 12000, last_year: 10000}, {month: "Feb", revenue: 18000, last_year: 14000}, {month: "Mar", revenue: 15000, last_year: 16000}]
chart "Monthly revenue" kind=bar items=sales x=month y=revenue format=money
chart "Revenue vs last year" kind=line items=sales x=month y=revenue,last_year labels="This year,Last year" format=money
chart "Revenue by month" kind=donut items=sales x=month y=revenue format=money
```

`x=` and `y=` name fields, as `sum(list, 'price')` does, so they're written without quotes; `items=` is any expression that gives a list, like `items={filter(sales, 'open')}`. The props are in the [reference](components.md#chart). How it treats data:

- Bar and line take up to 6 fields in `y=`, separated by commas with no spaces. Each is a series in the theme's series colors, all on one scale, with grouped bars side by side and a legend below (only for 2 or more). `labels=` names them in the legend; otherwise it shows the field names. One field draws exactly as it always has, in the accent, with no legend. More than 6 shows a message instead.
- A `kind=bar` chart of categories draws its bars across, as `kind=hbar` draws them, with each item's name on the left and its value at the end, at every width: a row holds a whole name and a whole amount, where upright bars have room for neither. They stay upright when the items are in time order (dates, months, weekdays, quarters, years, or x numbers that rise), when the chart has `chart-line`, `chart-rule`, `chart-band` or `chart-note` under it, or when there are too many to stay about as tall as the upright chart (more than 13 items of one field, fewer with several; on a phone, narrower than 480 px, as many as fit `kind=hbar`'s 1200 px, since upright bars that narrow get thin and lose their labels). For a longer ranking, write `kind=hbar`. Screen readers and Copy text get the same either way. Before this, `kind=bar` drew across only on a phone.
- Amounts under a million are written in full ($172,500), by bars, in legends, in a donut's middle and on a `meter`; from a million up they're shortened ($1.2M). A label with no room for the full amount is shortened ($172.5K) instead of being cut, and labels side by side are then all shortened together. The axis is the exception: its ticks are short from 10,000 up ($50K, $100K), since they mark the scale. Tips always give the exact amount.
- Pie and donut take one field. Each item with a value above 0 is a slice, in list order, and the legend below shows each slice's label, value and share. More than 6 slices keeps the 5 largest and adds an "Other" slice holding the rest. A donut shows the total in its middle, formatted by `format=`. Zero values are left out; a negative value, or nothing above 0, shows a message instead. A comma list in `y=` is a warning, and only the first field is used.
- Stacked (`kind=stacked`) takes up to 6 fields, like bar. Each item is one bar, and each field a segment in the series colors, from the bottom up in the order written, with a legend. Positive values stack up from 0 and negative ones down from it. A field without a number is left out of that bar, never counted as 0. The total sits above each bar when every bar has room.
- `values=true` (bar, hbar, stacked) writes each bar's value, in the chart's `format=`, outside its end or inside when there's no room, and only where it fits; grouped bars get one label each, stacked bars a total on top and each tall enough part's value inside. Bar and stacked charts already label a few wide bars without it; hbar always labels. `highlight="Mar"` (the x value of one item) keeps that item's bars in full color and fades the others, with a warning, and an ordinary chart, if no item matches. Under a bar or line chart, `chart-band "Healthy" from=30000 to=45000` shades a range behind the data (`tone=` picks its color role), named at its edge; like `chart-rule` it widens the scale, and a chart takes at most 4 of each.
- Area (`kind=area`) is a line with the space under it filled down to 0, for amounts over time. Unlike a line, its scale always includes 0. Up to 6 fields draw as overlapping areas with a legend; a missing number breaks the area there.
- Funnel (`kind=funnel`) takes one field. Each item is a stage, top to bottom in list order, as wide as its value against the largest, narrowing to the next stage's width. Beside each band are its name, its value and its share of the stage before (`640 · 53%`). At most 12 stages; a negative value shows a message instead.
- Waterfall (`kind=waterfall`) takes one field. Each item is a change: its bar starts where the running total stands and ends where the change takes it, rises in the good color and falls in the bad one, joined by thin lines. `total="Net income"` adds a last bar from 0 to where the changes end. An item without a number is a gap, and the total carries on without it.
- Bullet (`kind=bullet`) takes one field, plus `target=` naming the field with each item's goal. Each item is a row: its name and "actual of target" (`$310K of $400K`), a bar for the actual and a dark tick at the target. Each row has its own scale, so KPIs in different units sit together; `format=` applies to every row, so mix money with counts only under `format=number`. The bar is good at or past the target, warn within 15% of it and bad further off; `good=down` turns that round for costs, churn or response times. An item with no target is drawn in the accent and not judged; one with no actual is a gap. At most 20 rows; a negative value shows a message instead.
- Heatmap (`kind=heatmap`) takes one field, plus `rows=` naming the field with each item's row; `x=` names its column. Each item is a cell, shaded in the accent by its number (darker is more, from 0, or the lowest value when some are negative, to the highest), with a key below. Rows and columns go in the order they first appear. A cell no item fills is left empty, and so is an item without a number; when two items share a cell, the first is shown and the line says so. Numbers sit in the cells when they all fit, as whole numbers if that's what it takes; column labels thin out when they'd run together, and too many columns for the width show a message instead.
- Scatter (`kind=scatter`) puts a dot per item at its `x` and `y` numbers, each on its own number scale (0 isn't forced in), so it's the one kind with a numeric x-axis. `label=` names each dot, `size=` sizes dots by a number (their area), `group=` colors them by category with a legend (at most 6), and `labels="Risk,Return"` names the two axes. Items without both numbers aren't drawn, with a warning. It's the one chart Tab lands on: the arrow keys move from dot to dot in x order and show each dot's tip, as hovering does. Screen readers get how the two numbers relate ("Return mostly rises as Risk rises") and the dots as a table.
- Treemap (`kind=treemap`) takes one field. Each item above 0 is a rectangle whose area is its share of the total, laid out squarified (rows kept as close to square as they can be) with the biggest at the top left, in a stronger accent for more (never at a strength where its words would miss AA contrast). Names and values sit inside where they fit; every part is in the tip, the summary and the data table. At most 60 parts: the smallest, and any too small to see, are drawn together as one "N others" rectangle. Negative values show a message.
- Sankey (`kind=sankey`) takes `from=` and `to=` naming each flow's ends and one `y=` field for its amount (no `x=`). Places are columns worked out from the flows (each one column after the furthest place flowing into it; places nothing flows out of go last, and places nothing flows into sit just before what they feed), as tall as what flows through them, joined by bands as thick as their amounts, in the source's series color. Repeated pairs are added up. Flows without both ends or a number above 0 are left out with a warning; flows that go round in a circle, or more columns than fit the width, show a message. At most 40 places and 120 flows.
- `format=percent` shows values that are already percentages with a % sign: a rate of 42 reads 42%, on every kind.

For one number against its range, like progress toward a goal or a score, use `meter` instead of a chart: a `ring` or a `gauge`, colored bad, warn or good by `bands=`:

```
state score=72 done=41
meter "Health score" kind=gauge value=score max=100 bands="60,85"
meter "Goal reached" value=done max=50 format=percent
```

- Each item is one category, in list order, evenly spaced. Line charts don't treat x as dates or numbers.
- A value must be a number. A missing field, `null`, or text (even `"12"`) is a gap: no bar, and the line breaks there instead of joining across it. Nothing is turned into 0. A missing label shows as "—".
- Bars always include 0, with negative values below it. A line is scaled from its lowest to its highest value, rounded out to whole ticks; a constant line gets room above and below.
- Labels are thinned out evenly when they'd overlap. Bars and points never are.
- An empty list, a value that isn't a list, or no numbers at all shows "No data to chart" or "No numbers to chart". More than 200 items, or too little width for them, shows a message saying so instead of a partial chart.
- Problems a model can fix (items that aren't a list, gaps, too little room) are reported once through the engine's `onWarning`, not on every frame.

### Selects

`select` picks one option from a list, in a field that opens the list in a [popup](engine.md#popups):

```
state departments=[{id: "eng", name: "Engineering"}, {id: "sales", name: "Sales"}, {id: "legal", name: "Legal", full: true}] department=""
select "Department" items=departments value=id label=name unavailable=full bind=department placeholder="Choose a department"
```

`items=` is a list of records, with `value=` naming the field to store and `label=` the field to show, or a plain list of text or numbers, each its own value and label. `bind=` holds the chosen value, and `on=` runs after it's stored. The props are in the [reference](components.md#select). How it treats options:

- A value is text or a number, 0 included; `0` and `"0"` are different options. Items with no usable value, or repeating an earlier option's value, aren't offered.
- `unavailable=` names a field that, when `true`, greys an option out; it can't be chosen by pointer or keyboard.
- A `bind=` value no option has shows the placeholder, and the state keeps its value. To offer "all", add an option for it, like `{id: "", name: "All departments"}`.
- With no options, items that aren't a list, or more than 200 options, the field says so ("No options", "Too many options") and doesn't open. Narrow a long list with `filter()` or `search()`.
- Long labels are cut with an ellipsis, in the field and in the list.
- Problems a model can fix (no value field, repeated values, a chosen value no option has, too many options) are reported once through `onWarning`.

With `multiple=true` it picks several, for filters like which regions to show. `bind=` then holds a list of the chosen values, starting from a list in state:

```
state regions=["West", "East", "Central", "South"] shown=["West", "East"] sales=[{region: "West", amt: 820}, {region: "East", amt: 610}, {region: "South", amt: 380}]
derive picked={len(shown) ? filter(sales, 'region', shown) : sales}
select "Regions" items=regions bind=shown multiple=true placeholder="All regions"
chart "Sales" kind=hbar items=picked x=region y=amt
```

- Each option has a box, ticked when chosen. Choosing one adds or removes it and runs `on=`; the list stays open until Escape, Tab or a press outside. The values are kept in the options' order.
- The field shows the chosen labels, or the first ones and how many more when they don't fit ("West, East +2"), or the placeholder when none are chosen.
- `filter(list, 'field', chosen)` keeps the items whose field is any chosen value. An empty list keeps none, so show everything then, as above.
- A `bind=` that isn't a list, or values no option has, are reported through `onWarning`.

### Dates

`date-picker` picks one calendar day, in a field that opens a month calendar in a [popup](engine.md#popups):

```
state due=""
date-picker "Due date" bind=due min="2026-01-01" max="2027-12-31"
```

The props are in the [reference](components.md#date-picker). How it treats dates:

- **The value** is text, `YYYY-MM-DD`, or `""` for no date: a day on the calendar with no time and no time zone. SayShape works dates out itself (leap years, month lengths, weekdays) instead of using JavaScript's `Date`, so a date never shifts by a day across time zones and text like `2026-02-30` is never quietly read as March 2.
- **Limits.** `min=` and `max=` are inclusive. Days outside them are greyed out and can't be chosen, and paging stops at them. A limit that isn't a real date is ignored, and if `min` is after `max` both are, each with a warning.
- **Values it can't use.** A bound value that isn't a real date shows "Invalid date"; one outside the limits is still shown but can't be chosen again. Both are reported once through `onWarning`. Drawing never changes state.
- **Opening.** The calendar opens on the chosen date's month, or else on today's, moved inside the limits. Today is the device's local day, or the engine's `today` option, which tests and screenshots use to fix it.
- **Choosing** a day, or Today, writes `bind=`, closes the calendar and runs `on=` if the date changed. Clear, and Delete or Backspace on the field, write `""`, unless `required=true`.
- **Locale.** Month and day names are US English, weeks start on Sunday, and the field shows dates like "Tue, Mar 3, 2026". There's no other locale yet.

With `range=true` it picks a start and an end, for report filters like the last 30 days. `bind=` then holds `{from, to}`, starting from a record in state:

```
state period={from: "", to: ""} orders=[{id: 1, date: "2026-10-02", amt: 120}, {id: 2, date: "2026-10-12", amt: 340}]
derive shown={filter(orders, 'date', period)}
date-picker "Period" bind=period range=true
stat label="Revenue" value={money(sum(shown, 'amt'))}
```

- **Choosing.** The first day pressed (or entered with the keyboard) marks the start; the band follows the pointer to show the range so far. The second day writes both ends, earliest first, closes the calendar and runs `on=` if the range changed. The start is the calendar's own until then, never state.
- **Presets.** Last 7 days and Last 30 days end today and stay inside `min=` and `max=`. Clear, and Delete or Backspace on the field, write `{from: "", to: ""}` unless `required=true`.
- **The field** shows "Oct 6 – Oct 16, 2026", without the year when it doesn't fit, and across years "Dec 28, 2026 – Jan 3, 2027".
- **Filtering.** `filter(list, 'date', period)` keeps the items from the start to the end, both included, and every item while the range is empty. A value that isn't a `{from, to}` record shows "Invalid dates" and is reported through `onWarning`.

### Tables

`table` shows a list of records as rows, with one `table-column` line per field, in the order written:

```
state equipment=[{id: "laptop", name: "Laptop", price: 1200, stock: 12}, {id: "monitor", name: "Monitor", price: 350, stock: 24}] selected="" sortField="name" sortDirection="asc"
table "Available equipment" items=equipment key=id bind=selected sort=sortField direction=sortDirection
  table-column "Equipment" field=name
  table-column "Price" field=price format=money
  table-column "In stock" field=stock format=number
```

Every table sorts on its own: pressing a header sorts the rows by that column (numbers and dates largest or newest first, text A to Z), pressing it again reverses the order, and a third press puts the rows back as the list has them. Only the sorted column shows an arrow. That choice is the person's, kept by the table itself, never in state. `sortable=false` turns it off for a list whose order matters, and it is off for a table of one row, inside a slide, and for a table showing one page of a longer list (`slice()` in its `items=`, directly or through `derive` lines), since it would sort only that page. To read or set the sort from the spec, use state: `sort=` and `direction=` make the headers set those states instead (press to sort, press again to flip), exactly as before, and `bind=` with `key=` makes the rows pressable (`on=` runs after the selection is stored). The props are in the [reference](components.md#table). How it treats data:

- **Cells.** Text columns show text as written, numbers like `1,200.5` and true/false as Yes/No. `number` and `money` columns show only numbers, right-aligned; text like `"12"` is never read as a number. Missing fields, `null`, lists, records and values a column can't show appear as `—`. `0` and `false` are values, not missing. Very large or small numbers use scientific form (`1E300`) instead of being cut short.
- **More formats and cell styling.** `format=percent` (42 reads 42%, as in charts), `compact` (1,250,000 reads 1.25M) and `date` (YYYY-MM-DD text reads Mar 3, 2026; dates are text, never `Date`). `tone=sign` on a column colours negative numbers bad and positive good; `tone=status` (any field name) draws each cell as a badge in the tone (good, warn, bad, accent, muted) that row's `status` field holds. `bar=true` on a number column draws a theme-coloured bar behind each number, sized to the column's largest value (negatives run left of a zero line, in the bad colour). `total=true` on the table (or `total="Grand total"`, the text for its first cell) adds a pinned totals row summing number, money and compact columns, formatted like the column, and included in copied text and the screen reader tree. A table cut off sideways fades at the cut edge. The formats live in `src/components/formats.ts`.
- **Links and pictures.** `format=link` shows a field's https address short and opens it in a new tab; `href=url` on any column opens the address in the record's `url` field from the column's own text (`table-column "Item" field=name href=url`). A press on the words opens the link, and one elsewhere in the row still selects it. An address that isn't whole and https stays plain text. `format=image` draws a picture from its address as a small square, from the app's own site and the hosts it allows, like `image`.
- **Dressing.** A table styles what its columns don't say (`table-dress.ts`); a column's own `format=`, `tone=`, `align=` or `bar=` always wins, and `dress=false` on the table turns all of it off. Number columns are right-aligned with separators, except years, IDs, codes and phone numbers (named like `year`, `id`, `ref`, `invoice`, `code`, `zip`, `phone`, `order_no`, or holding different whole numbers that run one after another, like deal 3100, 3101, 3102), which stay as written (`10421`), never get money or bars, and are never summed by `total=`. YYYY-MM-DD text takes the date format. Money is used only when a currency shows (`$`, `€`, `INR`): in a column's own header, or in the table's title for the columns holding amounts (named like `amount`, `price`, `cost`, `total`, `revenue`; or, when none is, any column not named as a count or measure), so quantities and hours under `table "Deals ($)"` stay numbers; text amounts like `"€1,200"` stay as written but line up and sort as numbers. A column named `status` or `stage`, or holding only clear status words, draws badges: green for Paid, Done, Complete, Delivered, Approved, Resolved; orange for Due, Pending, At risk, On hold; red for Late, Overdue, Failed, Declined, Rejected, Blocked; neutral for any other word. A rise or fall is never coloured by guessing. A column of nothing but whole https addresses becomes links, shown short (`example.com/shop/tent`), or small pictures where its field is named for one (`photo`, `logo`, `avatar`) or the addresses end like one (`.png`). One main amount column (the money column, or the only number column) gets bars when there are four or more rows, none negative, and room for them without squeezing the text. A table of more than 10 rows shows its first 8 and a quiet **Show all 50** with the real count, which becomes **Show fewer** once open; the rest are still sorted, totalled, copied, read by screen readers and drawn in saved pictures. `total=` sums dressed number columns too.
- **Sorting.** The list itself is never reordered: the table shows a sorted copy, of every row, comparing the values themselves, never the text shown. A totals row stays at the bottom, and a selected row stays selected. Ascending puts numbers by value, then text alphabetically (ignoring case, with numbers in text compared as numbers, so "Item 2" comes before "Item 10"), then false and true; descending reverses that. Missing values always go last (in a table sorting on its own, empty text too), and equal values keep their list order. A sort state naming no column leaves the list in order.
- **Selection.** `bind=` holds the selected row's `key=` value, text or a number (0 included), so the selection stays with its record when the table is sorted or the list changes. Rows with no key, or a key an earlier row already has, can't be selected. A selected key no row has selects nothing; the state keeps its value until something changes it.
- **Space.** Columns get their natural width, and spare room goes to text columns. When space is short, number columns shrink first to fit their values (headers wrap between words instead of being cut), then text columns are narrowed, but never below a minimum or their longest word, so words aren't split, and numbers are never cut. On a phone, cells take less padding where that's what lets the columns fit. Numbers are right-aligned, header included. A table taller than the screen keeps its header in view as it scrolls. A text cell that no longer fits on one line wraps in full, and its row grows to the tallest cell; only text longer than eight lines is folded to them (ending with an ellipsis) with a **Show all** toggle under it, which shows the rest (a button to screen readers, which always read the whole cell). Headers of a table with `sort=` always show a faint arrow, so it is clear they can be pressed without hovering. If the columns still don't fit, the table scrolls sideways: every column keeps a readable width, the first column stays pinned at the left, and a scrollbar shows under the rows. It scrolls with a sideways swipe or Shift and the wheel, by dragging the rows or the scrollbar, and with the arrow keys, Home and End once the scrollbar has focus. More than 200 rows (or 64 columns) shows a message saying so instead of a cut-down table. Show a page of a long list with `take()` or `pagination`.
- **Keyboard.** Pressable headers and rows are each a Tab stop and work with Enter and Space, and so is Show all. Its headers are Tab stops whenever it sorts; a table with `sortable=false` (or that can't sort, as above) and no `bind=` adds none.
- Problems a model can fix (items that aren't a list, missing or repeated keys, cells their column can't show, too many rows or columns, too little room) are reported once through `onWarning`. While a spec streams in, a table whose columns haven't arrived shows "No columns yet".

## Forms

An `input` says what's wrong under it once it's been typed in and left: `required=`, `kind=email` or `kind=number` text that isn't one, or its own `error=` (shown while it isn't empty). A `check` takes `required=` (it must be ticked) and `error=` (its message, default Required) and says so once it's been toggled. A message goes as soon as the value is written from elsewhere, such as a form cleared after sending.

`button validate=true` checks the whole form first: every shown field in the button's card (or, with no card around it, the open dialog or the screen) shows its message, keyboard focus moves to the first wrong one and a screen reader hears what's wrong, and `on=` runs only when nothing is. Fields inside `each` count; fields hidden by `if=`, on other screens or `disabled=` don't.

```
state email="" terms=false
card
  input "Email" bind=email kind=email required=true
  check "I accept the terms" bind=terms required=true error="Accept the terms to continue"
  button "Create account" validate=true on=emit:signup
```

A compact form puts its fields in one `row`, without labels: each field's `placeholder=` is then its name to screen readers, a message still shows under it, and a button beside it stays level with the field. The row wraps on a narrow screen. An icon-only button (`icon=` and `label=`, no text) is square, at least 44 px on a phone, and `label=` is what screen readers say and its tip; the parser warns when it's missing. On a button with text, `label=` is only what screen readers say, and should start with the text, as in `button "Remove" label="Remove {e.name}"`.

```
state desc="" amount=null category="Food" day="" categories=["Food", "Travel", "Home"] expenses=[]
row
  input bind=desc placeholder="Description" required=true
  input bind=amount kind=number placeholder="Amount" required=true
  select items=categories bind=category placeholder="Category"
  date-picker bind=day placeholder="Date"
  button "Add" validate=true on="add:expenses:{name: desc, amount: amount, category: category, day: day};set:desc:''"
each items=expenses as=e
  row
    text "{e.name}"
    text "{money(e.amount)}" tone=muted
    button icon=trash label="Remove {e.name}" variant=secondary on=remove:e
```

## Screens

A spec can hold several screens. Only one shows at a time: the first, until a button moves to another with `go:name`. `back` returns to the previous one, and the visible screen's name is in `{screen}`.

```
state qty=1
screen name=product title="Trail socks"
  stepper "Quantity" bind=qty min=1
  button "Add to cart" on=go:cart
screen name=cart title="Your cart"
  text "{qty} pairs"
  button "Keep shopping" variant=secondary on=back
```

State is shared by every screen. Screens only go at the top level, and their names are plain words (letters, digits and `_`). `go:` to a screen that doesn't exist does nothing. A screen written without `name=` gets a warning but still shows when it's the first, so a lone `screen title="Team hours"` isn't left blank; it can't be the target of `go:`. Your app can move between screens too, with `ui.go("cart")` and `ui.back()`, and hears every move through the `navigate` event. The next screen slides in from the right, and `back` slides it out again; with reduced motion on, screens just change.

## Slide decks

`deck` shows its `slide`s one at a time, with arrows and a dot per slide that show on it while a mouse is over the deck, after a tap, or while the keyboard is on it. The slide shown is a number in state, starting at 0, named by `bind=` (the way a `carousel` keeps its page). Write a deck at the top level, not inside a card, and a slide per idea, with the slide's title as the point it makes:

```
state page=0
deck bind=page footer="Northwind · Confidential"
  slide "Q3 business review" layout=title eyebrow="Q3 2026"
    text "Revenue is up 18% on last year" style=lead tone=muted
  slide "Three numbers that sum up the quarter"
    grid min=220
      stat label="Revenue" value="$4.82M" change="+18%"
      stat label="New customers" value="312" change="+9%"
  slide "What we do next"
    timeline
      step "Hire two in support" time="Nov" status=current
      step "Open the Denver warehouse" time="Dec" status=upcoming
```

The props are in the [reference](components.md#deck) and [for slides](components.md#slide), generated from the definitions. How decks behave:

- **A slide is 16:9.** It is as wide as its space and laid out at 960 by 540, then drawn scaled to fit. Where that space is narrower than 440 pixels, as on a phone, it is 3:4 instead, laid out again at 540 by 720 so its words stay large. Its quoted text is its title, which it draws itself; everything indented under it goes below the title, centred in what is left. On a `layout=title` slide the title and what is under it sit together at the bottom left.
- **Too much on a slide shrinks it, then cuts it off.** Content that is too tall is laid out wider and drawn smaller, down to 60% of its size. Past that it is cut off at the bottom, and a warning names the slide and says to split it in two. A `table` or `list` shows about five rows on a slide, so show the top few with `take()` and `sort()`, a total, or a chart.
- **Props that fill in the slide.** `eyebrow=` is a few words above the title in the accent color, `subtitle=` a quieter line under it, `footer=` on the deck a short line at the bottom left of every slide, `numbers=false` takes away the number in the corner (2 / 4) and `progress=true` draws a thin bar along the bottom showing how far through the deck it is.
- **Agenda and backup slides.** A `layout=agenda` slide lists the other slides' titles by itself (not opening slides, quotes, itself or backup slides; in a deck with two or more `layout=section` slides, it lists those): up to six lines, then "and N more". `appendix=true` marks a backup slide after the main ones: it is left out of the count and the agenda and is numbered "Appendix 1 / 2".
- **State is shared.** Every slide reads and writes the same state, so a `segmented` for the region can change what every slide shows, and a button with `on=set:page:3` jumps to the fourth slide. `on=` on the deck runs after the slide changes.
- **Only the slide shown exists.** The others are neither drawn, pressed nor read out, and a slide still being written draws what has arrived so far, so a deck streams in a slide at a time.
- **Moving.** The arrows, the dots, Left, Right, Home and End (after a click on the slide, or while one of the deck's controls has focus) and a sideways swipe move between slides. `transition=push` (the default) brings the next slide in from the side people are moving to, `fade` fades it in and `none` doesn't move; with reduced motion nothing moves or fades.
- **Screen readers** hear a region called a slide deck, named by the slide shown ("Slide 2 of 4"), with the arrows and dots as buttons, and each slide as a group named by its title. Copy text gives the slide shown.
- **No colors or sizes.** A slide uses the theme's slide tokens ([Themes](engine.md#slides)), so the same deck matches every brand. A host can show a logo in every slide's corner (`theme.deck.logo`).

A `slide` outside a `deck` is an error and is skipped, and so is anything but a `slide` written directly inside a `deck`. A `deck` without `bind=` gets a warning.

## Conditions

Every element accepts `if=`. The element (and everything inside it) is shown only while the condition is true.

```
state water=true read=false walk=true drink=true
text "Packed!" tone=good if=water
text "All done" if={read && walk && drink}
```

To show several lines under one condition, put them under a line holding only `if=`. Like `each`, it has no look of its own:

```
if={count(todos, 'done') == len(todos)}
  text "All done!" tone=good
  button "Start over" on=clear:todos
```

Right after an `if=` line (a block or an element with `if=`), at the same indent, `else` shows its lines when the condition doesn't hold, and `else if={…}` adds another case. Like `if`, it needs nothing to close it, so a spec still streams line by line:

```
state view="Week"
segmented bind=view options="Week,Month,Year"
if={view == 'Week'}
  text "This week"
else if={view == 'Month'}
  text "This month"
else
  text "This year"
```

An `else` with no `if=` line just before it is an error, and it and its lines are skipped.

## Tips

Every element accepts `tip=`: a short explanation shown in a small bubble over it on hover, on keyboard focus, or on a tap on a touch screen, and hidden with Escape. An element that isn't pressable becomes a Tab stop when it has a tip, and screen readers read the tip after the element's name. Tips are for what a label or a number means, not for anything people must read to use the screen.

```
state open=14
stat label="Open orders" value={open} tip="Paid, not yet handed to the carrier"
button "Ship all" on=set:open:0 tip="Marks every open order shipped"
```

## Motion

Every element with a box of its own accepts `enter=`: how it comes in the first time it's drawn in sight. A container with `stagger=true` brings its children in one after another instead of all at once:

```
column enter=rise
  text "Yosemite weekend" style=title
row stagger=true enter=rise
  stat label="Days" value="2"
  stat label="Hikers" value="3"
  stat label="Water (L)" value="18"
button "Plan it" on=emit:plan enter=scale
```

- **Roles, not timings.** `fade` fades in; `rise` fades in moving up a little; `scale` fades in growing from a little smaller. The engine chooses the duration, the distance and the easing; a spec never names them.
- **Once, when it comes into sight.** An element further down the page plays its entrance when it's scrolled to, and never again: not after scrolling away and back, not when state changes, not when a later line of a streamed spec arrives. A line that arrives while a spec streams in enters as it arrives. An edit to the spec keeps what was already shown at rest, even when lines above it were added or removed; a changed line plays as new.
- **`stagger=true`.** Each child takes its turn with its own `enter=`, else the container's, else `fade`, a short step apart (children past the tenth go with the tenth). With `each` inside, every copy takes a turn. The container's own `enter=` then moves only its own frame, not its children.
- **Only the drawing moves.** Layout, pressing, Tab and screen readers see every element where it will end up, from the first frame.
- **Reduced motion wins.** With reduced motion (the person's setting) or the engine's `animate: false`, everything is drawn in its final state at once, as in a saved picture. This changed with entrance motion: reduced motion now wins even over a host's `animate: true`, and stills fades, gliding values and scenes too ([the engine](engine.md#options)).
- **Problems the parser reports**, each a warning that keeps the element: a role that isn't one of the three, a `stagger=` that isn't `true` or `false`, either prop on `each` or `if` (put it on the element around it), on an element its parent draws (a `menu-item`, a `table-column`, a chart layer), and `stagger=` on an element without children. A component's own prop named `enter` or `stagger` keeps its meaning.
- The model guide explains these only with `GuideOptions.motion`.

## Pictures

An `image` can be more than a picture in a column. These are kept out of the default model guide (like motion); the parser accepts them either way, and a guide option (`pictures: true`, [model.md](model.md)) tells the model about them:

```
image "Lake at dawn" src="/lake.jpg" ratio=16:9 zoom=slow
  text "Quiet mornings" style=title
  text "Cabins by the water"
  button "Book" on=emit:book
```

- **Elements under an image** are laid over it. The picture is at least as tall as its `ratio=` and grows to hold them; short content sits in the middle. The engine darkens the photo only as much as the words need: most behind them, less above and below. Buttons and other controls over it work as anywhere. `caption=` isn't shown on such an image (a warning says so): write the words as a `text` line.
- **Readable by construction.** The app, not the spec, darkens the photo and draws what is over it in light text, so it reads on any photo, light, dark or busy, at the same contrast as text anywhere else (4.5:1). Specs never choose an overlay, color or shade. In a forced-colors mode (Windows Contrast Themes) the photo is left out and the words sit on the person's own colors.
- **`shape=rounded|square|circle`.** The outline (rounded is the default and follows the theme's corners; `circle` is fully rounded, so `ratio=1:1` gives a round avatar). `fit=cover` (default) crops the edges to fill the space and `fit=contain` shows the whole picture.
- **`zoom=slow`.** The photo drifts about 10% closer over several seconds, once, when it comes into sight. It changes how the picture is painted, never where anything sits. With reduced motion or `animate: false` the picture stays still.

## Rows: where children sit, and uneven widths

A `row` splits its width equally. `justify=start|center|end` keeps children together at their own width, at the start, in the middle or at the right. `justify=between` spreads them: the last one ends at the right edge, like a price after a dish's name or a "See all" link.

`split=1:2` gives children uneven widths, one part (1 to 9) each: the second here is twice as wide as the first, like a page beside a narrow side column. Up to four parts; a child without one counts as 1. Where a part would be too narrow to read, the children go one under another. Models hear about `split=` only with the `scale: true` guide option.

```sayshape
row split=1:2
  column
    text "Contact" weight=semibold
    text "Phoenix, Arizona" tone=muted
  column
    text "Experience" weight=semibold
    row justify=between
      text "Lead designer"
      text "2021 to now" tone=muted
```

## Pieces to look at: color sets, backdrops, shapes and QR codes

For a piece the [`design`](components.md) element has no size for, or one built by hand. All opt-in: nothing changes for a spec that doesn't use them, and models hear about them only with the `design: true` guide option (on in the MCP server).

```sayshape
look palette=gold type=editorial
image "Pale flowers" src=/images/flowers.jpg wash=light
  text "Casa Flora" style=display
  row justify=between
    text "Corn soup"
    text "$9"
  qr "https://example.com/menu" label="Scan to order" size=sm
```

- **`look palette=`** `warm`, `bold`, `soft`, `cool`, `gold` or `mono`: a set of colors kept in the engine, each with a light and a dark side (the app's own side is used). A spec still names a set, never a color. The page is painted in the set's own background. Status colors (good, warn, bad) stay the app's.
- **`look backdrop=`** `sky`, `sunset`, `dusk`, `night` or `accent`: a gradient behind the whole page. Words, lines and charts take colors that read on every part of it. An app's own `Theme.fills` win.
- **`wash=light`** on an `image` with elements over it: dark words on a faded photo, instead of light words on a darkened one. The fade is strong enough for AA over any photo.
- **`format=`** `business`, `square`, `portrait`, `story`, `wide` or `page`, on a `card` or an `image` with elements over it: a fixed shape, up to a set width. A `spacer` directly inside takes the room left over; without one the content sits in the middle. Content too tall for the shape makes it wider while there's room, then taller: words are never cut.
- **`qr "https://…"`** with `label=` and `size=sm|md|lg`: up to about 200 characters, always dark on white so phones can read it. What it holds is written under it.

A host that turns looks off (`look: false`) turns `palette` and `backdrop` off with them, and a person's forced colors win over all of it.

## Larger charts and text

`scale=lg|xl|full` on `text` and `chart` draws it larger, for a poster, a menu or a wall screen. A chart's labels grow with it, and large text shrinks to fit a narrow screen. `bars=thin|thick` sets how heavy the bars are on a bar chart (`bar`, `hbar`, `stacked`, `waterfall`). Like pictures, these are kept out of the default model guide; the parser accepts them either way, and a guide option (`scale: true`, [model.md](model.md)) tells the model about them. There are no pixel sizes.

```sayshape
state sales=[{month: "Jan", total: 42}, {month: "Feb", total: 55}, {month: "Mar", total: 61}]
text "First quarter" style=display scale=xl
chart "Monthly sales" kind=bar items=sales x=month y=total bars=thick scale=lg
```

## Rules (experimental)

Off unless the host turns on behavior ([the engine](engine.md#behavior-experimental-off-by-default)); without it, `every` is an unknown element. A rule changes state by itself on an interval, while its condition holds:

```
state running=false left=60
every 1s if={running && left > 0} do=dec:left
stat label="Seconds left" value={left}
button "{running ? 'Pause' : 'Start'}" on=toggle:running
```

- One unindented line: `every`, how often (`16ms` to `60s`, like `every 250ms` or `every 1s`; faster is run at `16ms`), an optional `if={…}`, and `do=` with actions. `on=` is read as `do=`.
- `do=` only changes state: `inc`, `dec`, `toggle`, `set`, `add`, `remove`, `clear`. A rule with `emit:`, `go:`, `back` or `notify:`, or one that writes `screen`, is skipped with an error; one that writes what a `dialog` binds is warned about, and that write is skipped.
- Its actions run in order, each seeing the last, as chained `on=` actions do: `do="inc:vy:{9.8*0.03};set:y:{min(260, y + vy*0.03)}"`. `dec` never goes below 0; write `set:y:{y - 5}` to go past it.
- `if=` and `do=` may also use `sin`, `cos`, `tan`, `atan2`, `sqrt`, `clamp` and `lerp`.
- It starts once the spec is complete. Its first run is one interval after `if=` turns true, and rules due together run in the order written.
- It counts runs, not clock time: it pauses while the page is hidden or the screen is out of sight, and doesn't catch up afterwards. A countdown in a hidden tab pauses.
- At most 8 rules, each with at most 8 actions; a rule doesn't grow a list past 500 items.
- A rule nothing on the screen can stop (its `if=` reads nothing a control writes) gets a warning: add `if={running}` and a button `on=toggle:running`.

## Not JavaScript

Models often reach for code when a spec needs logic. Each kind of code line gets an error saying what to write instead, so one repair can fix it: `let`, `const` and `var` (use `derive name={…}` or `state`; inside a scene, when scenes are on, `let a={…}` is a scene line instead: a value for the lines below it), `function` and `return` (use `derive`), `for` and `while` (use `each`), `elif` (use `else if={…}`), `if (…) {` and closing braces (use `if={…}` lines and indentation), `//` comments (use `#`), and sentences of prose.

## Comments

Lines starting with `#` are ignored.

## Errors

SayShape never stops on a mistake. Each problem becomes a diagnostic with a line number:

- **Errors** (unknown element, element in the wrong place, nesting more than 100 levels deep): that line and anything nested under it are skipped.
- **Warnings** (unknown prop, bad value, broken expression, a name nothing defines, a loop variable outside its `each`): the element still renders, and the bad part is ignored. A broken expression or an unknown name still leaves part of the element empty, so a host that checks a model's spec should send those back too: `needsFix(diagnostic)` is true for every problem worth fixing ([checking a spec](model.md#check-a-spec-before-showing-it)).
- **Data warnings** (a chart with no numbers in its field, or whose `items=` can't be worked out; a total or chart that left out values it couldn't read; a slash date that needs its order): found when the screen is laid out with its data, on the line that showed it. The screen still draws, and they go away when the data is fixed.

```
L10  Unknown element "sparkle". It was skipped, along with anything inside it
L4   "button" has no prop "colour". Known props: on, variant, disabled, if
L7   variant should be one of primary, secondary, danger; got "huge"
```
