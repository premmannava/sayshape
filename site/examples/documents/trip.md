# Weekend camping trip

Four of us are driving up on **Friday evening** and back on Sunday.

## What it will cost

The trip costs $340, or $85 each. Move the sliders if the plan changes.

```sayshape
state people=4 nights=2 site=38 food=22 shared=88
derive total={nights * site + people * nights * food + shared}
grid min=140 gap=12
  stat label="Total" value={money(total, 0)}
  stat label="Each person" value={money(total / people, 2)}
slider "People: {people}" bind=people min=1 max=10
slider "Nights: {nights}" bind=nights min=1 max=7
```

Food is $22 a person each day, the campsite is $38 a night, and fuel and firewood come to $88.

## What to pack

```sayshape
state items=[{text: "Tent and pegs", done: true}, {text: "Sleeping bags", done: true}, {text: "Stove and fuel", done: false}, {text: "Headlamps", done: false}, {text: "First aid kit", done: false}]
derive packed={count(items, 'done')}
progress value={packed} max={len(items)} label="{packed} of {len(items)} packed" show=percent
each items=items as=t
  check "{t.text}" bind=t.done
```

## Who is doing what

```sayshape
state jobs=[{id: 1, job: "Book the site", who: "Maya", status: "Done"}, {id: 2, job: "Buy food", who: "Sam", status: "To do"}, {id: 3, job: "Check the tent", who: "Leo", status: "Doing"}, {id: 4, job: "Fill the cooler", who: "Ana", status: "To do"}]
board items=jobs stage=status stages="To do,Doing,Done" title=job detail=who key=id move=true
```

## Good to know

- Quiet hours start at 10 pm.
- The last shop is 20 minutes before the campsite.
