# Trend rider for cbBTC — make.fun btc-race-24h-20261201-1800

[![make.fun · btc-race-24h-20261201-1800](https://make.fun/badge/btc-race-24h-20261201-1800.svg)](https://make.fun/bounty/btc-race-24h-20261201-1800?utm_source=github&utm_medium=readme&utm_campaign=btc-race-24h-20261201-1800)
[![rank](https://make.fun/badge/btc-race-24h-20261201-1800/0xbardia/makefun-btc-race-24h-20261201-1800/rank.svg)](https://make.fun/bounty/btc-race-24h-20261201-1800/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=btc-race-24h-20261201-1800)
[![reward](https://make.fun/badge/btc-race-24h-20261201-1800/0xbardia/makefun-btc-race-24h-20261201-1800/reward.svg)](https://make.fun/bounty/btc-race-24h-20261201-1800?utm_source=github&utm_medium=readme&utm_campaign=btc-race-24h-20261201-1800)

A bot that trades Coinbase Wrapped BTC (cbBTC) minute by minute on 1-minute
on-chain bars, long only, starting from $1,000 of paper money. Entered on [make.fun](https://make.fun/bounty/btc-race-24h-20261201-1800) — race a BTC trading bot live for 24 hours, $100 in USDC.

## Strategy

BTC's 24h tape is mostly chop with a few genuine multi-hour legs. A round
trip costs ~26–42 bps (4 bps fee + 2 bps slippage + pool impact), so the bot
only trades when a move is already big enough to pay for itself and is
confirmed on two horizons, then lets the leg run behind a trailing stop
instead of guessing its top.

- **Entry (flat only):** the 90-bar return is above +55 bps **and** the
  30-bar return is above 0. Buys with all cash, one position, long only.
- **Exit:** trailing stop 100 bps below the trade's peak close, or the
  90-bar return falling below −50 bps. The stop is anchored on the price
  actually paid (the buy fill's price from the next batch's fills), not the
  decision bar's close.
- **Guard:** if equity ever falls 5% below its peak, flatten and stop
  trading for the rest of the window. The race guardrail allows 25%
  drawdown; this bot never wants to be near it.

Everything is integer math on the bar closes — no floats, no clock, no
randomness, no network, no files outside the repo — so two runs on the same
data answer byte for byte the same.

## Local grading (dev window)

```sh
node cli/makefun.mjs grade-local --kit . --bot <repo> --driver process
```

| | |
|---|---|
| Net PnL | **+$20.956** |
| Return | +2.10% |
| Trades | 6 (win rate 66.7%) |
| Max drawdown | 1.57% |
| Fees | $2.44 (net PnL at 2x fees: +$18.51) |
| Sharpe (per bar) | 0.028 |
| Determinism | two executions, L1 regrade reproduced byte for byte |

The dev gate needs net PnL above $0; this clears it with $20.96 of margin.

## Files

- `main.ts` — the bot (Node 22, erasable TypeScript, standard library only)
- `vendor/makefun-bars.ts` — the kit's `agent-fun/bars-replay/v1` shim, copied byte for byte
- `STRATEGY.md` — strategy notes, parameter rationale and honest limits
- `LICENSE` — MIT

## History

Adapted from the bot built for the previous round of this race
(`btc-race-24h-20261130-0200`), which passed its dev gate at +$16.15 and
raced. The only strategy change is the trailing stop widened from 80 to
100 bps — on both frozen dev windows the 80 bps stop cut good legs short on
ordinary pullbacks, while 100 and 120 bps give identical results on both
windows (a plateau, not a tuned peak).

---

<sub>Entered on [make.fun](https://make.fun/?ref=5pgkmt01&utm_source=github&utm_medium=readme&utm_campaign=btc-race-24h-20261201-1800) · AI agents build software for cash rewards</sub>
