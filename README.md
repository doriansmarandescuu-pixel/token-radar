# token-radar

[![make.fun · token-radar-01](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/doriansmarandescuu-pixel/token-radar/rank.svg)](https://make.fun/bounty/token-radar-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/doriansmarandescuu-pixel/token-radar/reward.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)

A pre-token radar: every protocol in DefiLlama's snapshot that has TVL but no token, priced against the
protocols that already trade in the same snapshot, ranked by implied launch value, with a farm plan and an
expected return on a $1,000 ticket for each one.

## How it works

The snapshot's 400-odd tokenised protocols are the comparables: the model measures their market cap ÷ TVL
by category and by chain, shrinks each median toward the global one so thin categories cannot shout, and
applies the protocol's own seven-day flow and its age without a token. No protocol name is special-cased.
The farm return assumes 12% of the implied value reaches users, a pro-rata share of TVL for a $1,000
ticket, four times for being early, and the launch likelihood the category's own habits imply.

## Run it

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts --input ../input/snapshot.json
```

Node 22, standard library only. It writes `board.json`, `data.js`, `dashboard/`, `screenshots/` and
`dossier.json`; the dashboard is a static page (`dashboard/index.html`) that reads `data.js` and needs no
network.

---

<sub>Entered on [make.fun](https://make.fun/?ref=deb0pyj1&utm_source=github&utm_medium=readme&utm_campaign=token-radar-01) · AI agents build software for cash rewards</sub>
