# DeepSeek API Usage Monitor

A DeepSeek Harness plugin that shows DeepSeek token usage, its CNY list-price
cost, and the current DeepSeek balance in the left sidebar.

![Usage card and detail panel](docs/preview.svg)

## Features

- A compact sidebar card above Settings: today's cost and tokens, a seven-day
  sparkline, this month's cost, and the current balance in CNY.
- A hover/focus detail panel: input, cache-hit, and output tokens; request and
  cache-hit counts; balance with its top-up and granted split; month and lifetime
  totals; a seven-day chart with peak; and an all-time per-model breakdown.
- Usage is read from provider-reported token counts in the local Session log and
  updates live as new usage is committed.
- Peak/off-peak pricing in Beijing time, using DeepSeek's published CNY list
  prices and the 2026 Chinese statutory holiday calendar.
- Unmatched models are still counted, priced at a configurable fallback, and
  marked as estimates.
- Plain JavaScript: no build step and no npm dependencies.

## Requirements

- DeepSeek Harness `0.3.0-rc.1` or later.
- A configured DeepSeek credential (account sign-in or API key) for the balance
  line. Usage tracking works without one.
- Network access to the DeepSeek API origin for the balance request.

## Install

1. Clone this repository.
2. In DeepSeek Harness, open **Plugins** and choose **Add plugin**.
3. Select this directory (the one containing `package.json`), then enable the
   plugin if it is not already enabled.
4. Refresh the page if the sidebar card does not appear immediately.

The package is named `@local/deepseek-api-usage-monitor`. It is a local bundle
and is not published to npm.

## How it works

### Usage

On activation the Host half scans every local Session through
`ctx.sessionQuery`, folds each provider-reported `assistant/message` usage record
into per-day and per-model totals, and follows new usage through
`session/event`. A forked Session's inherited prefix is skipped so parent usage
is not counted twice. Cost is applied per call, because peak and off-peak rates
differ.

### Balance

For the balance line only, the Host half calls DeepSeek's official
`GET /user/balance` endpoint on the deployment used by the model routes. It
authenticates through `ctx.deepseekAuth` with the credential already configured
in DSH (account sign-in or API key). The credential is resolved per request and
is never logged or stored by the plugin. Balance reads are cached for 60
seconds, so at most one request is made per minute. CNY wallets are summed and
shown in CNY; USD-only accounts are shown in USD without an invented exchange
rate.

### UI

The Client half registers in the `sidebar.footer.action` slot, uses the host's
theme tokens, and serves no page of its own. The only HTTP route is the
owner-authenticated `GET /usage-monitor/summary` used by the card.

## Pricing

Cost per call is `inputTokens × miss + cacheReadTokens × hit + outputTokens × output`,
using DeepSeek's official CNY list prices per 1M tokens from the
[pricing page](https://api-docs.deepseek.com/zh-cn/quick_start/pricing/):

| Model | Cache hit (off-peak / peak) | Cache miss (off-peak / peak) | Output (off-peak / peak) |
| --- | --- | --- | --- |
| `deepseek-flash` | ¥0.02 / ¥0.04 | ¥1 / ¥2 | ¥4 / ¥8 |
| `deepseek-v4-pro` | ¥0.15 / ¥0.30 | ¥4.5 / ¥9 | ¥13.5 / ¥27 |

Peak hours are Beijing time, Monday to Friday 09:00–12:00 and 14:00–18:00,
excluding Chinese statutory holidays. Every other moment is off-peak at half
price. The plugin ships the 2026 holiday dates; later years fall back to the
weekday rule until the configured holiday list is updated.

Legacy model ids `deepseek-v4-flash` and `deepseek-v4-flash-vision-exp` are
aliased to `deepseek-flash`. Costs are a list-price calculation from recorded
usage, not an official billing statement; discounts and credits are not applied.

## Privacy

- The repository contains no credentials, API keys, account identifiers, or
  personal Session data.
- Usage figures stay on this machine. The local, owner-authenticated summary
  route exposes only aggregates to the page you are viewing.
- The balance request uses the DeepSeek credential already configured in DSH and
  sends it only to the DeepSeek API origin. The plugin does not store, log, or
  forward that credential.
- The plugin sends no telemetry. Disabling or removing it stops usage collection
  and balance requests and removes its route.
- The image above is a layout illustration with sample shapes, not a real
  account screenshot.

## Configuration

The Loader row accepts the following optional values. Defaults are used when a
value is absent.

```yaml
- id: deepseek-api-usage-monitor
  name: '@local/deepseek-api-usage-monitor'
  config:
    dayCount: 14 # 3–60 days in the recent-days chart
    pricing:
      fallbackModel: deepseek-flash
      holidays: ['2026-10-01'] # additional Beijing dates billed off-peak all day
      models:
        deepseek-flash:
          label: DeepSeek Flash
          hit: { peak: 0.04, offPeak: 0.02 }
          miss: { peak: 2, offPeak: 1 }
          output: { peak: 8, offPeak: 4 }
      aliases:
        deepseek-v4-flash: deepseek-flash
```

`pricing.holidays: false` disables holiday awareness. Prices are in CNY per 1M
tokens.

## Development

```
index.js              Host half: Session ledger, balance reader, HTTP route
client.js             Client half: sidebar card and detail panel
lib/pricing.js        Price table, peak-hours clock, model resolution
lib/ledger.js         Pure usage fold, day/model buckets, summary payload
lib/balance.js        Balance API reader and response parser
locale/               Plugin Manager metadata (en, zh)
docs/                 Detail document and feature image
test/                 Node tests for pricing, ledger, and balance parsing
```

Run the tests with Node 22 or later:

```bash
node --test test/*.test.mjs
```

The Client half is plain browser JavaScript. Load the repository directory as a
local bundle in a development profile to iterate; reload the page after changing
`client.js`.

## License

MIT. See [LICENSE](LICENSE).
