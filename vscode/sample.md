# Weekend camping trip

Four of us are driving up on **Friday evening** and back on Sunday. This file is ordinary Markdown, and the parts you can press are `sayshape` blocks.

## What it will cost

Campsite, food, fuel and firewood. Change the numbers to see what each person owes.

```sayshape
state people=4 nights=2 site=38 food=22 shared=88
derive total={nights * site + people * nights * food + shared}
grid min=140 gap=12
  stat label="Total" value={money(total, 0)}
  stat label="Each person" value={money(total / people, 2)}
slider "People: {people}" bind=people min=1 max=10
slider "Nights: {nights}" bind=nights min=1 max=7
```

## Where the money goes

```sayshape
state costs=[{item: "Campsite", amount: 76}, {item: "Food", amount: 176}, {item: "Fuel", amount: 64}, {item: "Firewood", amount: 24}]
chart kind=bar items=costs x=item y=amount format=money values=true
```

## Who is doing what

Drag a card when something is done.

```sayshape
state jobs=[{id: 1, job: "Book the site", who: "Maya", status: "Done"}, {id: 2, job: "Buy food", who: "Sam", status: "To do"}, {id: 3, job: "Check the tent", who: "Leo", status: "Doing"}, {id: 4, job: "Fill the cooler", who: "Ana", status: "To do"}]
board items=jobs stage=status stages="To do,Doing,Done" title=job detail=who key=id move=true
```

## Notes

- Quiet hours start at 10 pm.
- The last shop is 20 minutes before the campsite.
