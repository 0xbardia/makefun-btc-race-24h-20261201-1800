// Trend rider for cbBTC on 1-minute bars — make.fun btc-race-24h-20261201-1800.
//
// Idea: BTC's 24h tape is mostly chop with a few genuine multi-hour legs.
// A round trip costs ~26-42 bps (4 bps fee + 2 bps slippage + pool impact),
// so the bot only trades when a move is already big enough to pay for itself
// and is confirmed on two horizons, then lets the leg run behind a trailing
// stop instead of guessing its top.
//
//   Entry (flat only): the 90-bar return is above +55 bps AND the 30-bar
//     return is above 0 (the short horizon agrees the move is still alive).
//     Buys with all cash, one position, long only.
//   Exit: trailing stop 100 bps below the trade's peak close, or the 90-bar
//     return falling below -50 bps (the trend has turned). The trailing
//     stop is anchored on the price actually paid: the peak starts at the
//     buy fill's price (read from the next batch's fills), not at the
//     decision bar's close, so a fill that gaps away from the signal does
//     not leave the stop too close to — or too far from — the entry.
//   Guard: if equity ever falls 5% below its peak, flatten and stop trading
//     for the rest of the window (the race guardrail allows 25% drawdown;
//     this bot never wants to be near it).
//
// Revision vs the previous round's bot (btc-race-24h-20261130-0200, which
// passed its dev gate at +$16.15): the trailing stop widened from 80 to
// 100 bps. On both frozen dev windows the 80 bps stop cut good legs short
// on ordinary pullbacks, while 100 and 120 bps give identical results on
// both windows — a plateau, not a tuned peak — so 100 bps keeps the
// downside cap while letting a leg breathe. Everything else (entry,
// confirmation, exit return, 5% guard) is unchanged: the entry and exit
// logic was re-checked bar by bar against the harness fills and the stop
// is still anchored on the fill price, never the signal close.
//
// Everything is integer math on the bar closes (no floats, no clock, no
// randomness, no network, no files outside the repo), so two runs on the
// same data answer byte for byte the same. Prices are the bar closes at
// price_scale 5; returns are in basis points, truncated toward zero.

import { runBars } from "./vendor/makefun-bars.ts";
import type { BarsState, Batch, OrderInput } from "./vendor/makefun-bars.ts";

const SYMBOL = "CBBTC";

// Strategy parameters (basis points unless named otherwise).
const LOOKBACK_BARS = 90; // trend window for the entry/exit return
const CONFIRM_BARS = 30; // short window that must agree with the entry
const ENTRY_RETURN_BPS = 55; // 90-bar return that opens a trade
const EXIT_RETURN_BPS = -50; // 90-bar return that closes a trade
const TRAIL_BPS = 100; // trailing stop below the trade's peak close
const GUARD_BPS = 500; // stop trading once equity is 5% under its peak
const MAX_SLIPPAGE_BPS = 150; // cap on the fill's move from the latest close

const BPS = 10000n;

// Return of `now` over `then`, in basis points (truncated toward zero).
function returnBps(now: bigint, then: bigint): bigint {
  if (then === 0n) return 0n;
  return ((now - then) * BPS) / then;
}

const closes: bigint[] = []; // one close per CBBTC bar, in arrival order
let lastBarT = -1; // close time of the latest bar folded in
let tradePeak = 0n; // highest close since the current position opened
let awaitingFill = false; // a buy was decided last batch; its fill sets the peak
let peakEquity = 0n; // highest equity seen this run
let stopped = false; // drawdown guard tripped: no more trading

function closeOf(state: BarsState): bigint | null {
  return state.close(SYMBOL);
}

await runBars({
  onBatch(state: BarsState, _batch: Batch): OrderInput[] {
    const close = closeOf(state);
    if (close === null) return [];
    // Fold each new bar once (a batch may carry no CBBTC bar).
    const bar = state.latest.get(SYMBOL);
    if (bar !== undefined && bar.t !== lastBarT) {
      lastBarT = bar.t;
      closes.push(close);
    }

    // Mark the equity peak every batch; the guard watches it.
    if (state.equity > peakEquity) peakEquity = state.equity;

    if (state.warmingUp) return [];

    const pos = state.positions.get(SYMBOL);
    const held = pos !== undefined && pos.qty > 0n;

    // Anchor the trailing stop on the price actually paid: the buy fill
    // reported in this batch (at most one open position, so any filled buy
    // of the symbol is ours). A batch with no filled buy while flat means
    // the buy was rejected: clear the flag and trade normally again.
    if (awaitingFill) {
      let filled = false;
      for (const fill of _batch.fills) {
        if (fill.symbol === SYMBOL && fill.side === "buy" && fill.status === "filled") {
          tradePeak = BigInt(fill.price);
          filled = true;
        }
      }
      awaitingFill = false;
      if (!filled && held) tradePeak = close; // fallback: no fill record
    }

    // Drawdown guard: flatten once, then sit out the rest of the window.
    if (!stopped && peakEquity > 0n && state.equity * BPS < peakEquity * (BPS - BigInt(GUARD_BPS))) {
      stopped = true;
      if (held) {
        return [{ side: "sell", symbol: SYMBOL, qty: pos.qty, max_slippage_bps: MAX_SLIPPAGE_BPS }];
      }
      return [];
    }
    if (stopped) return [];

    if (held) {
      if (close > tradePeak) tradePeak = close;
      // Trailing stop: 100 bps under the trade's peak close.
      if (close * BPS < tradePeak * (BPS - BigInt(TRAIL_BPS))) {
        return [{ side: "sell", symbol: SYMBOL, qty: pos.qty, max_slippage_bps: MAX_SLIPPAGE_BPS }];
      }
      // Trend gone: the 90-bar return has turned clearly negative.
      if (closes.length > LOOKBACK_BARS) {
        const ret = returnBps(close, closes[closes.length - 1 - LOOKBACK_BARS]);
        if (ret < BigInt(EXIT_RETURN_BPS)) {
          return [{ side: "sell", symbol: SYMBOL, qty: pos.qty, max_slippage_bps: MAX_SLIPPAGE_BPS }];
        }
      }
      return [];
    }

    // Flat: enter only on a confirmed trend.
    if (closes.length <= LOOKBACK_BARS) return [];
    const retLong = returnBps(close, closes[closes.length - 1 - LOOKBACK_BARS]);
    if (retLong <= BigInt(ENTRY_RETURN_BPS)) return [];
    const retShort = returnBps(close, closes[closes.length - 1 - CONFIRM_BARS]);
    if (retShort <= 0n) return [];
    if (state.cash < 1000000n) return []; // below the $1 minimum notional
    awaitingFill = true; // the fill in the next batch anchors the trailing stop
    return [{ side: "buy", symbol: SYMBOL, notional_quote_units: state.cash, max_slippage_bps: MAX_SLIPPAGE_BPS }];
  },
});
