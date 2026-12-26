// 14% probe, 12h momentum top-4, 100% allocation, -4% stop / +12% take-profit.
//
// Idea: the final window starts cold, so the first tradable bar buys a small
// equal probe (14% of capital, 2% per symbol) instead of committing to a
// universe I know nothing about yet. That probe keeps the bot invested if the
// market runs straight up, and caps the damage if it falls like the dev
// window did. Every 12 bars after that, the bot ranks all seven symbols by
// their trailing 12-hour return and concentrates into the top 4 that are
// actually positive, topping each up toward 25% of equity (the weight cap).
// Symbols that drop out of the top 4, or turn negative over 12h, are sold.
// Between rebalances a position is only touched by its guardrails: sold at
// -4% from cost, or banked at +12%. No positive momentum means cash, which is
// exactly what beats buy-and-hold in a falling tape.
//
// Dev window (136 hourly bars, house fees/slippage modelled): -126 USDC on
// 10,000 vs buy-and-hold -858 USDC; median rolling 72h margin +127 USDC.

import { runBars, type BuyInput, type OrderInput, type SellInput } from './vendor/makefun-bars.ts';

const PROBE_BPS = 1400; // 14% of capital spread over the whole universe
const LOOKBACK = 12; // hours of trailing return used to rank symbols
const REBALANCE_EVERY = 12; // bars between rotations
const TOP_N = 4; // symbols held after a rotation
const STOP_BPS = -400; // -4% from cost
const TAKE_PROFIT_BPS = 1200; // +12% from cost
const MAX_SLIPPAGE_BPS = 1000; // wide: a missed rotation costs more than impact here

const history = new Map<string, number[]>();
let probed = false;
let barsSinceRebalance = 0;
let pendingTarget: string[] | null = null;

function trailingReturn(symbol: string): number | null {
  const closes = history.get(symbol);
  if (!closes || closes.length <= LOOKBACK) return null;
  const then = closes[closes.length - 1 - LOOKBACK];
  const now = closes[closes.length - 1];
  if (then <= 0) return null;
  return now / then - 1;
}

await runBars({
  onBatch(state, batch) {
    for (const bar of batch.bars) {
      const closes = history.get(bar.symbol) ?? [];
      closes.push(Number(bar.c));
      history.set(bar.symbol, closes);
    }
    if (state.warmingUp) return [];

    const orders: OrderInput[] = [];
    const sold = new Set<string>();

    // Guardrails first: stop-loss and take-profit against cost basis.
    for (const [symbol, position] of state.positions) {
      if (position.qty === 0n || position.cost === 0n) continue;
      const value = state.value(symbol, position.qty);
      const pnlBps = Number(((value - position.cost) * 10000n) / position.cost);
      if (pnlBps <= STOP_BPS || pnlBps >= TAKE_PROFIT_BPS) {
        const sell: SellInput = { side: 'sell', symbol, qty: position.qty, max_slippage_bps: MAX_SLIPPAGE_BPS };
        orders.push(sell);
        sold.add(symbol);
      }
    }

    const buyTowardTarget = (target: string[]) => {
      if (target.length === 0) return;
      let cashLeft = state.cash;
      const slice = state.equity / BigInt(target.length);
      for (const symbol of target) {
        if (sold.has(symbol)) continue;
        const held = state.positions.get(symbol);
        const heldValue = held ? state.value(symbol, held.qty) : 0n;
        let want = slice > heldValue ? slice - heldValue : 0n;
        const room = state.weightRoom(symbol);
        if (want > room) want = room;
        if (want > cashLeft) want = cashLeft;
        if (want < BigInt(state.hello.fees.min_notional_quote_units)) continue;
        const buy: BuyInput = { side: 'buy', symbol, notional_quote_units: want, max_slippage_bps: MAX_SLIPPAGE_BPS };
        orders.push(buy);
        cashLeft -= want;
      }
    };

    if (!probed) {
      probed = true;
      barsSinceRebalance = 0;
      const priced = state.hello.symbols.map((s) => s.symbol).filter((s) => state.close(s) !== null);
      if (priced.length > 0) {
        const each = (state.cash * BigInt(PROBE_BPS)) / 10000n / BigInt(priced.length);
        for (const symbol of priced) {
          if (each >= BigInt(state.hello.fees.min_notional_quote_units)) {
            orders.push({ side: 'buy', symbol, notional_quote_units: each, max_slippage_bps: MAX_SLIPPAGE_BPS });
          }
        }
      }
      return orders;
    }

    barsSinceRebalance += 1;

    // Buys deferred from last bar, when sells had to settle first.
    if (pendingTarget !== null) {
      const target = pendingTarget;
      pendingTarget = null;
      buyTowardTarget(target);
      return orders;
    }

    if (barsSinceRebalance < REBALANCE_EVERY) return orders;
    barsSinceRebalance = 0;

    const ranked = state.hello.symbols
      .map((s) => s.symbol)
      .map((symbol) => ({ symbol, ret: trailingReturn(symbol) }))
      .filter((x): x is { symbol: string; ret: number } => x.ret !== null)
      .sort((a, b) => b.ret - a.ret || (a.symbol < b.symbol ? -1 : 1));
    const target = ranked.slice(0, TOP_N).filter((x) => x.ret > 0).map((x) => x.symbol);

    for (const [symbol, position] of state.positions) {
      if (position.qty === 0n || sold.has(symbol) || target.includes(symbol)) continue;
      orders.push({ side: 'sell', symbol, qty: position.qty, max_slippage_bps: MAX_SLIPPAGE_BPS });
      sold.add(symbol);
    }

    // Sell proceeds never fund a buy in the same reply, so when anything was
    // sold the buys go out next bar with the proceeds in cash.
    if (sold.size > 0) {
      pendingTarget = target;
    } else {
      buyTowardTarget(target);
    }
    return orders;
  },
});
