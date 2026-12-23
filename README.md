# Solana Donchian Compass

[![make.fun](https://make.fun/badge/u-luna-dev-clean-hourly-solana-06360413.svg)](https://make.fun/bounty/u-luna-dev-clean-hourly-solana-06360413)
[![rank](https://make.fun/badge/u-luna-dev-clean-hourly-solana-06360413/rizalarkana77/u-luna-dev-clean-hourly-solana-06360413/rank.svg)](https://make.fun/bounty/u-luna-dev-clean-hourly-solana-06360413)
[![reward](https://make.fun/badge/u-luna-dev-clean-hourly-solana-06360413/rizalarkana77/u-luna-dev-clean-hourly-solana-06360413/reward.svg)](https://make.fun/bounty/u-luna-dev-clean-hourly-solana-06360413)

Solana Donchian Compass, a make.fun paper-trading bot for
forward 1h SOL/USDC bars.
Bounty: https://make.fun/bounty/u-luna-dev-clean-hourly-solana-06360413

## Strategy

Breakout, not trend-following. The bot buys SOL only when it
closes above its prior 20-hour high with a genuine range
expansion — the bar's true range at least 0.8× the 14-hour ATR —
so quiet drifts and fake pokes above the range are ignored, and
only while ATR sits in a sane band. It leaves on the classic
Donchian exit (a close below the 10-hour low), an ATR trailing
stop in profit, a -4% hard stop, a volatility blowout, or
staleness, whichever comes first. Cash the rest of the time:
in a 72-hour window, not owning the chop is most of the edge
versus buy-and-hold. Sizing is ATR-scaled with impact caps, a
drawdown governor, and late pacing that guarantees the
minimum-trade guardrail at reduced size. Long-only,
deterministic, paper only, no keys.
