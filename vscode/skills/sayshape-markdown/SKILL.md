---
name: sayshape-markdown
description: Puts working charts, calculators, checklists, timelines and boards inside Markdown files, as fenced sayshape blocks. Use when writing or editing a .md file (a plan, budget, report, guide, comparison, tracker or notes) that has numbers to change, things to tick off, dates, stages or data to chart.
---

# SayShape blocks in Markdown

This person's editor draws a fenced `sayshape` block in a Markdown preview as a working interface. Write one where the reader would want to change, tick, move or compare something. Write everything else as ordinary Markdown.

## When to use a block

| The document has | Use |
|---|---|
| A cost, estimate or "what if" | A calculator: `slider` or `stepper` with `stat` |
| Steps to finish | A checklist: `each` with `check` |
| Numbers to compare | `chart` |
| Work across dates | `schedule view=timeline` |
| Work by stage | `board` |
| A list of records to filter and total | `report` |

Don't use a block for prose, short lists, a small table that is only read, or code. Most documents need one to three blocks, and many need none. Leave them out of files read mainly on GitHub, such as a README, unless the person asks: people there see the block as text.

## Rules

1. Fence the block with `sayshape`. One element per line; indent children 2 spaces.
2. Put `state` lines first, unindented, each list on one line. Work out totals with `derive`; never type them.
3. Say the main point in a plain sentence above the block, so the file still makes sense to someone who sees only text.
4. Don't repeat the Markdown heading as a title inside the block.
5. Only real numbers. If a starting number is a guess, say so in the text above it.
6. It isn't JavaScript or HTML, and there are no colors, fonts or sizes. Choose a role instead: `tone=good`, `style=title`.
7. What the reader changes isn't saved to the file. To update the document, edit the block.
8. `emit:` does nothing here. Don't add Save or Submit buttons.

## Examples

### Calculator

The trip costs $340, or $85 each for four people.

```sayshape
state people=4 nights=2 site=38 food=22 fuel=88
derive total={nights * site + people * nights * food + fuel}
grid min=140 gap=12
  stat label="Total" value={money(total, 0)}
  stat label="Each person" value={money(total / people, 2)}
slider "People: {people}" bind=people min=1 max=10
slider "Nights: {nights}" bind=nights min=1 max=7
```

### Checklist

```sayshape
state tasks=[{text: "Book the venue", done: true}, {text: "Send invitations", done: false}, {text: "Order food", done: false}]
derive finished={count(tasks, 'done')}
progress value={finished} max={len(tasks)} label="{finished} of {len(tasks)} done" show=percent
each items=tasks as=t
  check "{t.text}" bind=t.done
```

### Chart

Other kinds: `line`, `area`, `stacked`, `donut`, `funnel`, `waterfall`, `heatmap`, `scatter`. Use `format=number`, `money` or `percent`.

```sayshape
state sales=[{month: "Jan", actual: 12000, target: 10000}, {month: "Feb", actual: 9000, target: 11000}, {month: "Mar", actual: 15000, target: 12000}]
chart kind=bar items=sales x=month y=actual,target labels="Actual,Target" format=money
```

### Timeline

Dates are YYYY-MM-DD. Keep labels short.

```sayshape
state work=[{task: "Design", from: "2027-01-04", to: "2027-01-08", phase: "Prepare"}, {task: "Build", from: "2027-01-11", to: "2027-01-22", phase: "Make"}, {task: "Launch", from: "2027-01-26", to: "2027-01-26", phase: "Launch"}]
schedule items=work view=timeline start=from end=to label=task rows=task tone=phase
```

### Board

```sayshape
state jobs=[{id: 1, job: "Write the copy", who: "Maya", status: "Doing"}, {id: 2, job: "Record the video", who: "Sam", status: "To do"}, {id: 3, job: "Choose a name", who: "Leo", status: "Done"}]
board items=jobs stage=status stages="To do,Doing,Done" title=job detail=who key=id move=true
```

### Report over a list of records

`report` builds the filters, figures, charts and table by itself.

```sayshape
report "Support tickets" subtitle="This week" data=tickets filter=team
  count
  count status=Open
  avg hours
  bar team hours
  donut status
  table
state tickets=[{id: 101, team: "Billing", status: "Open", hours: 5}, {id: 102, team: "Billing", status: "Closed", hours: 3}, {id: 103, team: "App", status: "Closed", hours: 9}, {id: 104, team: "App", status: "Open", hours: 6}]
```

## Anything else

`reference.md`, beside this file, documents every element and function. It's long: search it for the element's name, such as `compare` or `tree`, and read only that part. Never invent an element or a property that isn't there.

If the preview shows "needs a fix" under a block, it names the line and the problem. Fix that line.
