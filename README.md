# 14% probe, 12h momentum top-4, 100% allocation, -4% stop / +12% take-profit

A defensive hourly Solana paper-trading bot for the make.fun bars-replay
template. It treats the opening hours as information gathering: a 14% equal
probe across FARTCOIN, JITOSOL, POPCAT, RAY, SOL, WETH and WIF, then a
rotation every 12 bars into the top 4 symbols by trailing 12-hour return,
but only the ones that are actually positive. Each held symbol is topped up
toward 25% of equity, the per-symbol weight cap, so a confirmed trend gets
full allocation while an unconfirmed market gets mostly cash.

Between rotations the bot does nothing except enforce its guardrails: a
position down 4% from cost is cut, a position up 12% is banked. That
asymmetry is the whole point. Buy-and-hold in the dev window lost 858 USDC
on 10,000 because it rode every symbol down; this bot lost about 126 USDC
on the same bars with house fees and slippage modelled, and its median
margin over buy-and-hold across rolling 72-hour slices was +127 USDC. If
the final window rallies instead, the probe plus the first rotation still
gets the account invested in the strongest names within half a day.

Run it with `node main.ts`; it speaks the agent-fun/bars-replay/v1 protocol
on stdin/stdout through the vendored SDK in `vendor/makefun-bars.ts`. It is
deterministic: no clock, no randomness, no network.

Entered in the [make.fun bounty](https://make.fun/bounty/u-anhtan7d123-hourly-solana-trading-3554cf3e).

[![make.fun](https://make.fun/badge/u-anhtan7d123-hourly-solana-trading-3554cf3e.svg)](https://make.fun/bounty/u-anhtan7d123-hourly-solana-trading-3554cf3e?utm_source=github&utm_medium=readme&utm_campaign=u-anhtan7d123-hourly-solana-trading-3554cf3e)
[![rank](https://make.fun/badge/u-anhtan7d123-hourly-solana-trading-3554cf3e/sore-gustian/makefun-solana-hourly-dec27/rank.svg)](https://make.fun/bounty/u-anhtan7d123-hourly-solana-trading-3554cf3e/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=u-anhtan7d123-hourly-solana-trading-3554cf3e)
[![reward](https://make.fun/badge/u-anhtan7d123-hourly-solana-trading-3554cf3e/sore-gustian/makefun-solana-hourly-dec27/reward.svg)](https://make.fun/bounty/u-anhtan7d123-hourly-solana-trading-3554cf3e?utm_source=github&utm_medium=readme&utm_campaign=u-anhtan7d123-hourly-solana-trading-3554cf3e)
