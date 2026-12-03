# What this dashboard is, and how to read it

**The question it answers:** of every protocol that has TVL and no token, which one is worth farming next, what
would its launch be worth, and what would a farmer actually take?

**The board** (`index.html`, `app.css`, `app.js`, reading `data.js`) ranks 226 pre-token protocols — all 40 on the
house watchlist and every rankable pre-token protocol below the floor in this snapshot. Columns, left to right:
the board rank by implied value, the protocol with its chains, its category, its TVL, its seven-day TVL flow, how
long it has run with no token, the implied launch value, the odds it launches at all, and the expected return on the
ticket the plan sizes for it. The three cards above the board answer the three questions a reader asks first: the
best farm return, the largest implied launch, and the protocol that has waited longest.

**Where the numbers come from.** Nothing is hardcoded. The 416 protocols in the same snapshot that already trade
with a market cap are the comparables; `calibrate()` measures market cap ÷ TVL per category and per chain, and
`score()` prices each pre-token protocol as:

    implied = TVL × category multiple × chain multiple × flow × maturity

Each median is shrunk toward the snapshot-wide median in log space (8 virtual observations for a category, 12 for a
chain) so a category with four comparables cannot shout, and each chain premium is capped at ±40%. Flow is the
seven-day TVL change, damped by half; maturity rises with the days a protocol has run tokenless. The Method tab
shows every category's median, how many comparables it rests on, and the shrunk multiple actually used.

**From value to money.** `farmSteps()` and the expected return treat a launch as 12% of the implied value reaching
users, a pro-rata share of TVL for a $1,000 ticket, four times for being early, and the launch odds the protocol's
category habits, age, flow and size imply — capped at 5% of the pool so one farmer never takes a whole airdrop.
The plan itself is written from the protocol's own record: its category decides the action (supply and borrow,
provide liquidity, bridge and use, stake, trade a hedge), its TVL decides the ticket, its age decides the hold.

**What the page deliberately does not do:** it does not promise a return, it does not name a protocol twice in two
places, and it does not hide the model's arithmetic — every row's detail view prints the five factors with that
protocol's own numbers in them, and the Method tab prints the measurement behind each multiple.

*(This file is part of the dashboard directory, so it ships with the page; the page does not load it.)*
