# Support report: November

> We answered 94% of tickets within a day, up from 88% in October. The numbers here are made up.

## Tickets each week

Tickets peaked in the third week, when the new app came out.

```sayshape
state weeks=[{week: "Nov 2", tickets: 120, answered: 116}, {week: "Nov 9", tickets: 135, answered: 130}, {week: "Nov 16", tickets: 210, answered: 189}, {week: "Nov 23", tickets: 135, answered: 129}]
chart kind=bar items=weeks x=week y=tickets,answered labels="Tickets,Answered in a day" format=number
```

## What people asked about

Signing in was the biggest topic, with 210 of 600 tickets.

```sayshape
state topics=[{topic: "Signing in", tickets: 210}, {topic: "Billing", tickets: 150}, {topic: "The new app", tickets: 140}, {topic: "Everything else", tickets: 100}]
chart kind=donut items=topics x=topic y=tickets format=number
```

## Do we need another person?

At 600 tickets a month and 15 minutes each, the work takes 150 hours: one full-time person, with nothing to spare.

```sayshape
state tickets=600 minutes=15 hours=150
derive needed={tickets * minutes / 60}
stat label="People needed" value={fixed(needed / hours, 1)} detail="{number(round(needed))} hours of work a month"
slider "Tickets a month: {number(tickets)}" bind=tickets min=200 max=1500 step=50
slider "Minutes for each one: {minutes}" bind=minutes min=5 max=40
```

## Next month

1. Rewrite the sign-in help page.
2. Add a "Forgot which email?" link.
3. Decide on a second person by December 15.
