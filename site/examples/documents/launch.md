# Launch plan: a coffee subscription

**Goal:** 100 paying customers by the end of March. The names and numbers here are made up.

## Timeline

Six weeks of work, with the launch on Tuesday, March 2.

```sayshape
state work=[{task: "Choose the beans", from: "2027-01-18", to: "2027-01-29", part: "Get ready"}, {task: "Design the box", from: "2027-01-25", to: "2027-02-12", part: "Get ready"}, {task: "Build the shop", from: "2027-02-01", to: "2027-02-19", part: "Get ready"}, {task: "Test with friends", from: "2027-02-22", to: "2027-02-26", part: "Test"}, {task: "Launch", from: "2027-03-02", to: "2027-03-02", part: "Launch"}]
schedule items=work view=timeline start=from end=to label=task rows=task tone=part
```

## Will it pay for itself?

At $18 a box and 100 customers, about $730 a month is left after costs. The price matters more than you'd expect: try it.

```sayshape
state price=18 customers=100 box=8.5 fixed=220
derive sales={price * customers}
derive left={sales - box * customers - fixed}
grid min=140 gap=12
  stat label="Sales a month" value={money(sales, 0)}
  stat label="Left after costs" value={money(left, 0)} tone={left < 0 ? 'bad' : 'good'}
slider "Price of a box: ${price}" bind=price min=10 max=30
slider "Customers: {customers}" bind=customers min=10 max=400 step=10
```

Each box costs $8.50 to fill and send. The shop and the storage are $220 a month.

## Risks

| Risk | What we'll do |
|---|---|
| Beans arrive late | Order from two roasters |
| Boxes get crushed | Post ten to ourselves first |
| Nobody hears about it | Give friends a month free to share |
