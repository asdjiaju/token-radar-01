[![make.fun](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/asdjiaju/token-radar-01/rank.svg)](https://make.fun/bounty/token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/asdjiaju/token-radar-01/reward.svg)](https://make.fun/bounty/token-radar-01)

# Token Radar

A token launch radar: the pre-token protocols in DefiLlama's index, ranked by
what their launch would be worth, with a farm plan for each one.

## What it does

`main.ts` (Node 22, standard library only) reads the sealed snapshot
`input/snapshot.json` — every protocol DefiLlama tracks at or above $5M of TVL,
fetched 2026-11-14 — and writes:

- `board.json`: 202 ranked rows. All 40 protocols on the snapshot's watchlist
  (TVL at or above the $50M floor, no token on record, not a wrapped, staked
  or bridged product of a token that already trades) plus 162 early rows:
  pre-token protocols the watchlist leaves out that could plausibly launch a
  token of their own. Each row carries its implied value and a six-step farm plan with
  a cost and a time for every step.
- `dashboard/`: a static page that renders with no network — the ranked board,
  a detail view for every protocol, a live-token view set aside, filters and
  sorting, and a sandbox that re-ranks the board under tweaked model
  constants.
- `screenshots/`: the board, a protocol's detail view, and a filtered view.
- `dossier.json`: the summary the judge reads, built by
  `vendor/makefun-board.ts`.

## The model (radar-2)

Implied value follows only from the snapshot's own figures:

```
implied = round( tvl_usd x 0.30
  x (1 + clamp(change_7d, -60, 120) / 100 x 0.6)
  x (0.6 + min(age_days, 1095) / 1095 x 0.4)
  x (1 + 0.05 x min(chains, 8)) )
```

TVL is the launch's size, seven-day growth is its momentum, age is how long
it has run with no token, and chain count is how wide its launch would reach.
No protocol name is special-cased: the same function scores every row, and
the dashboard states the constants so any row can be checked. "Records no
token" means the record carries no token, not that the protocol has none.
Implied value is a model, not a promise, and never a prediction that a token
will be issued.

## Run it

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts --input <snapshot.json|directory>
```

The run is deterministic: the same snapshot bytes always write the same
output bytes.
