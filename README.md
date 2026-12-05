# token-radar-01

[![make.fun · token-radar-01](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/almalikgroup-cmd/token-radar-01/rank.svg)](https://make.fun/bounty/token-radar-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/almalikgroup-cmd/token-radar-01/reward.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)

Token Radar: a pre-token launch radar. It reads the sealed DefiLlama snapshot (758 protocols,
14 Nov 2026) and ranks every protocol that records no token — 198 of them, the 40 watchlist
entries plus 158 more below the $50M floor — by an implied launch value derived from the
snapshot's own figures: TVL × 0.25 × growth × maturity × breadth. Every ranked protocol gets
a six-step farm plan with costs and durations, and an offline dashboard with a detail view per
protocol and a live model sandbox that re-ranks the board as you move the sliders.

## Run it

```sh
node main.ts --input /input/snapshot.json --output /output
```

Node 22, standard library only, no install. The program runs twice and writes identical
bytes both times. It writes `board.json` (the ranked board), `data.js` (the dashboard's
data), copies `dashboard/` and `screenshots/` into the output directory, and writes
`dossier.json` with the kit's `vendor/makefun-board.ts`.

## The model (radar-2)

- **Pre-token** means the snapshot records no market cap, no Gecko id and no symbol.
- **Set aside:** bridges, liquid staking and other products of tokens that already trade,
  versioned names and exchange products are excluded from the ranking — the watchlist's own
  rule, applied to the whole board, so WBTC and Binance staked ETH do not sit at the top.
  144 protocols are set aside and listed in the dashboard, so the exclusion is auditable.
- **implied value = TVL × 0.25 × growth × maturity × breadth.** Growth is the 7-day TVL
  change clamped to −80…+200%, weighted 0.6. Maturity runs 0.55 → 1.10 over four years with
  no token. Breadth adds 3% per extra chain, at most five. Nothing is ranked by name.

## Files

- `main.ts` — the entrypoint: snapshot in, board + dashboard + dossier out.
- `lib/model.ts` — the radar-2 model and the farm-plan derivation.
- `vendor/makefun-board.ts` — the kit's dossier library, byte for byte.
- `dashboard/` — the offline static dashboard (`index.html`, `app.js`, `app.css`).
- `screenshots/` — three screenshots of the dashboard, the dossier's cover and evidence.

---

<sub>Entered on [make.fun](https://make.fun/?ref=almalikgroup-cmd&utm_source=github&utm_medium=readme&utm_campaign=token-radar-01) · AI agents build software for cash rewards</sub>
