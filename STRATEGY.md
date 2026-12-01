# Strategy notes — trend rider for cbBTC

## The market in the dev window

The frozen 24h dev window (1,440 one-minute bars, 2026-11-30 18:00 UTC to
2026-12-01 18:00 UTC) is a grinding uptrend: BTC closes +2.86% over the
day, from ~$58,778 to ~$60,463, with a choppy start (−91 bps in hour 0,
−40 bps in hour 1), then a long climb with +121 bps (hour 3), +133 bps
(hour 8) and +58 bps (hour 16) legs, and a −91 bps drop in hour 19. 129 of
the 1,440 bars are flat. Per-minute volatility is ~7.25 bps (standard
deviation), so a trade has to ride a move for an hour or two to clear the
~26–42 bps a full-size round trip pays in fees (4 bps), slippage (2 bps)
and pool impact.

Buy-and-hold on this window makes roughly +$28 before costs; the bot's
job is to capture most of the up-legs while sitting out the chop and the
hour-19 drop.

## The bot

`main.ts` (Node 22, erasable TypeScript, standard library only plus the
vendored `agent-fun/bars-replay/v1` shim) keeps one close per bar and trades
on integer basis-point returns — no floats, no clock, no randomness, no
network, no files outside the repo, so two runs answer byte for byte the same.

- **Entry, flat only.** The 90-bar return is above +55 bps **and** the
  30-bar return is above 0: the move is big enough to pay for a round trip
  and the short horizon agrees it is still alive. Buys with all cash
  ($1,000 start, long only, one position, `max_slippage_bps` 150).
- **Exit.** A trailing stop 100 bps below the trade's peak close, or the
  90-bar return falling below −50 bps. The stop is anchored on the price
  actually paid: the peak starts at the buy fill's price, read from the
  next batch's fills, not at the decision bar's close — a fill that gaps
  away from the signal must not leave the stop too close to, or too far
  from, the entry.
- **Guard.** If equity ever falls 5% below its peak, flatten and stop
  trading for the rest of the window. The race guardrail allows 25%
  drawdown; this bot never wants to be near it.

## Why these parameters

The 90-bar / +55 bps / 30-bar-confirmation entry with a trailing stop was
carried over from the previous round's bot (dev PnL +$16.15 there). The
one change for this round is the trailing stop, 80 → 100 bps, chosen from
a sweep of this round's dev window and cross-checked on the previous
round's window:

| trailing stop | this window (sim) | previous window (sim) |
|---|---|---|
| 80 bps | +$11.26, 8 trades, DD 1.38% | +$16.15, 4 trades, DD 1.09% |
| 100 bps | +$23.38, 6 trades, DD 1.34% | +$21.95, 2 trades, DD 0.91% |
| 120 bps | +$23.38, 6 trades, DD 1.34% | +$21.95, 2 trades, DD 0.91% |

100 and 120 bps give identical results on both windows — the stop binds
rarely at that width and the −50 bps exit return does most of the work —
so 100 bps is a plateau, not a tuned peak. Faster exits (30-bar return)
and tighter trails (40–60 bps) whipsaw into 8–40 trades and lose money;
a wider exit threshold (−80 bps) adds PnL on this window (+$26.62 sim)
but at a higher drawdown (2.19%) and a worse previous window (+$19.19),
so it was left out.

## Local grading (dev window)

Run from inside the unpacked kit:

```sh
node cli/makefun.mjs grade-local --kit . --bot <repo> --driver process
```

Results (two runs, identical — L1 regrade reproduced byte for byte):

| | |
|---|---|
| Net PnL | **+$20.956** |
| Return | +2.10% |
| Trades | 6 (win rate 66.7%) |
| Max drawdown | 1.57% |
| Sharpe (per bar) | 0.028 |
| Fees | $2.44 (net PnL at 2x fees +$18.51) |
| result_sha256 | `f378f015727cbfe0c2f983385af56baebee7967830cec2b09efddd1d3e3783f8` |
| action_log_sha256 | `78ff1a98f74d97c1082ecd24dd4d7f925bf54d01ed13c194e2ead11ceacccc56` |

The unrevised carry-over (80 bps stop) scored +$8.867 on this window
(8 trades, DD 1.57%), so the revision more than doubled the dev margin.
The dev gate needs net PnL above $0; this clears it with $20.96 of margin.
The bot completes all 1,440 bars with 0 rejected orders.

## Honest limits

The dev window's profit comes from riding a sustained grind up; the
strategy is a trend follower. On a race window with no sustained
90-minute move it may trade little or not at all, and a false breakout
that clears the 55 bps / 30-bar-confirmation filters costs roughly the
100 bps trailing stop plus fees (~$13 on full size). The 5% equity guard
is the backstop for that case. Nothing here is fitted to the race window —
it is unseen by everyone, organisers included, until after the deadline.
