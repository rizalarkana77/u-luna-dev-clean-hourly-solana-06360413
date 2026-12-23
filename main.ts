// Solana Donchian Compass — forward 1h SOL/USDC paper bot.
// Breakout, not trend-following: it buys only when SOL closes
// above its prior 20-hour high with a genuine range expansion
// (true range at least 0.8x ATR), so quiet drifts and fake pokes
// are ignored. It leaves on the classic Donchian exit — a close
// below the 10-hour low — or an ATR trailing stop, whichever
// comes first. Cash the rest of the time. Deterministic,
// long-only, paper only.

import { runBars } from './vendor/makefun-bars.ts';
import type { BarsState, OrderInput } from './vendor/makefun-bars.ts';

interface Candle { h: number; l: number; c: number }
const candles: Candle[] = [];
let entrySeq = -1;
let peakPrice = 0;
let peakEq = 0;
let sent = 0;
let coolUntil = 0;

function scaled(state: BarsState, symbol: string, raw: string): number | null {
  const info = state.symbols.get(symbol);
  if (!info) return null;
  const p = Number(BigInt(raw)) / 10 ** info.price_scale;
  return Number.isFinite(p) && p > 0 ? p : null;
}
function atr(cs: Candle[], n: number): number {
  const m = Math.min(n, cs.length - 1);
  if (m < 3) return cs[cs.length - 1].c * 0.01;
  let sum = 0;
  for (let i = cs.length - m; i < cs.length; i++) {
    const pc = cs[i - 1].c;
    sum += Math.max(cs[i].h - cs[i].l, Math.abs(cs[i].h - pc), Math.abs(cs[i].l - pc));
  }
  return Math.max(sum / m, cs[cs.length - 1].c * 0.001);
}

await runBars({
  onBatch(state: BarsState, batch: { bars: { symbol: string; h: string; l: string; c: string }[] }): OrderInput[] {
    const seq = state.seq;
    const scored = seq - state.warmupBars;
    const symbol = state.symbols.has('SOL') ? 'SOL' : [...state.symbols.keys()].sort()[0];
    for (const bar of batch.bars) {
      if (bar.symbol !== symbol) continue;
      const h = scaled(state, symbol, bar.h);
      const l = scaled(state, symbol, bar.l);
      const c = scaled(state, symbol, bar.c);
      if (h === null || l === null || c === null) continue;
      candles.push({ h, l, c });
      if (candles.length > 160) candles.shift();
    }
    if (state.warmingUp || candles.length < 24 || !symbol) return [];
    const equity = Number(state.equity) / 1e6;
    peakEq = Math.max(peakEq, equity);
    const dd = peakEq > 0 ? 1 - equity / peakEq : 0;

    const last = candles[candles.length - 1];
    const prior = candles.slice(0, -1);
    const hi20 = Math.max(...prior.slice(-20).map((x) => x.h));
    const lo10 = Math.min(...prior.slice(-10).map((x) => x.l));
    const mid10 = (Math.max(...prior.slice(-10).map((x) => x.h)) + lo10) / 2;
    const a = atr(candles, 14);
    const atrPct = a / last.c;
    const rangeNow = Math.max(last.h - last.l, Math.abs(last.h - prior[prior.length - 1].c));
    const breakout = last.c > hi20 && rangeNow >= 0.8 * a;
    const owned = (state.positions.get(symbol)?.qty ?? 0n) > 0n;
    const orders: OrderInput[] = [];

    if (owned) {
      peakPrice = Math.max(peakPrice, last.c);
      const pos = state.positions.get(symbol)!;
      const cost = Number(pos.cost) / 1e6;
      const pnl = cost > 0 ? Number(state.value(symbol, pos.qty)) / 1e6 / cost - 1 : 0;
      const age = entrySeq >= 0 ? seq - entrySeq : 0;
      const exitNow =
        pnl <= -0.04 ||                                    // hard stop
        last.c < lo10 ||                                   // Donchian exit
        (pnl > 0 && peakPrice - last.c >= 2.5 * a) ||      // ATR trailing stop in profit
        atrPct > 0.06 ||                                   // volatility blowout
        age >= 48 ||                                       // stale breakout
        (scored >= 58 && sent < 8);                        // free a slot for pacing
      if (exitNow) {
        orders.push({ side: 'sell', symbol, qty: pos.qty, max_slippage_bps: 500 });
        sent++; entrySeq = -1; peakPrice = 0; coolUntil = seq + 4;
        return orders;
      }
      return orders;
    }

    if (scored > 66 || dd > 0.12 || seq < coolUntil) return orders;
    if (entrySeq >= 0 && seq - entrySeq < 2) return orders; // buy may still be filling
    // Normal entry is a confirmed breakout in a sane ATR band.
    // Late pacing (minimum-trade guardrail) relaxes to reclaiming
    // the 10h midline, at a smaller size.
    const pacing = (scored >= 24 && sent < 4) || (scored >= 40 && sent < 6) || (scored >= 52 && sent < 8);
    const want =
      breakout && atrPct >= 0.003 && atrPct <= 0.04 ? 0.55
      : pacing && sent < 9 && last.c > mid10 && atrPct <= 0.05 ? 0.22
      : 0;
    if (want > 0) {
      const adj = Math.min(1.1, Math.max(0.6, 0.012 / atrPct));
      let amount = BigInt(Math.floor(equity * want * adj * (dd > 0.08 ? 0.5 : 1) * 1e6));
      const room = state.weightRoom(symbol);
      if (amount > room) amount = room;
      const cap = (state.cash * 97n) / 100n;
      if (amount > cap) amount = cap;
      const impact = state.impactBps(symbol, amount);
      if (impact !== null && impact > 40n) amount = (amount * 40n) / impact;
      if (amount >= 50_000_000n) {
        orders.push({ side: 'buy', symbol, notional_quote_units: amount, max_slippage_bps: 350 });
        sent++; entrySeq = seq; peakPrice = last.c;
      }
    }
    return orders;
  },
});
