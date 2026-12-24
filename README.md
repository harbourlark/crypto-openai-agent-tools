# crypto-openai-agent-tools

[![CI](https://github.com/harbourlark/crypto-openai-agent-tools/actions/workflows/ci.yml/badge.svg)](https://github.com/harbourlark/crypto-openai-agent-tools/actions/workflows/ci.yml)
[![npm version](https://img.shields.io/npm/v/crypto-openai-agent-tools.svg)](https://www.npmjs.com/package/crypto-openai-agent-tools)
[![Node.js >=20](https://img.shields.io/badge/node-%3E%3D20-brightgreen.svg)](https://nodejs.org/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.9-blue.svg)](https://www.typescriptlang.org/)
[![OpenAI Agents SDK](https://img.shields.io/badge/%40openai%2Fagents-0.24-black.svg)](https://github.com/openai/openai-agents-js)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](./LICENSE)

Typed [OpenAI Agents SDK](https://github.com/openai/openai-agents-js) (`@openai/agents`) function tools and pure zero-network market analytics in TypeScript for live **Hyperliquid** perpetuals and cross-exchange crypto market data across **10 exchanges**, plus a guarded limit order tool that runs as a dry run by default.

Every request goes through the open-source [Siebly](https://siebly.io) ([siebly.com](https://siebly.com)) JavaScript and TypeScript SDKs, so this repo has no hand-written REST calls, signing code or hardcoded exchange endpoints. Public market data needs no exchange API keys.

## Architecture

```text
  @openai/agents  (Agent + run(), handoffs, Realtime or Voice agents)
                            |
                            v
        createCryptoMarketAgent() / createCryptoAgentTools(options?)
   +---------------------------------------------------------------+
   | 10 strict zod function tools                                  |
   |  Data (5): ticker | orderbook | candles | markets | HL funding|
   |  Analytics (4): imbalance | spread | HL extremes | candle sum |
   |  Execution (1): guarded limit order (dryRun by default)       |
   +---------------------------------------------------------------+
   | pure analytics subpath: crypto-openai-agent-tools/analytics   |
   | validation: symbols, exchanges (deduped), numeric bounds,     |
   | notional cap, distance-from-mid guardrail, timeouts           |
   +---------------------------------------------------------------+
   | lazy per-exchange Siebly REST client cache (clearClientCache) |
   +---------------------------------------------------------------+
        |        |       |     |       |       |      |      |     |     |
        v        v       v     v       v       v      v      v     v     v
   Hyperliquid Binance Bybit  OKX  Bitget  KuCoin  Gate Coinbase Kraken HTX
   (@siebly/hyperliquid-api, binance, bybit-api, okx-api, bitget-api,
    kucoin-api, gateio-api, coinbase-api, @siebly/kraken-api, @siebly/htx-api)
```

## Tools

| Tool | Inputs (`null` = default) | Returns |
| --- | --- | --- |
| `get_crypto_ticker` | `symbol`, `exchanges` | Best bid, best ask, mid and spread (bps) per exchange, plus per-exchange errors |
| `get_crypto_orderbook` | `exchange`, `symbol`, `depth` (1-50, default 10) | L2 bids and asks, mid, spread, latency |
| `get_crypto_candles` | `exchange`, `symbol`, `interval` (1m, 5m, 15m, 1h, 4h, 1d), `limit` (1-200, default 24) | OHLCV candles |
| `get_crypto_markets` | `base` or `query`, `exchanges`, `limit` (1-100, default 20) | Status, tick size, step size, minimum size, max leverage |
| `get_hyperliquid_funding` | `coins`, `limit` (1-100, default 15) | Hourly and annualised funding, open interest, mark, oracle and mid prices |
| `analyse_crypto_orderbook_imbalance` | `exchange`, `symbol`, `levels` (1-50, default 10) | Top-of-book bid/ask depth, volume and notional imbalance, directional pressure |
| `analyse_cross_exchange_spread` | `symbol`, `exchanges` | Best bid/ask venues, mid dispersion (bps), crossed-book check, tightest/widest venues |
| `analyse_hyperliquid_funding_extremes` | `sampleSize` (5-200, default 50), `topN` (1-20, default 5) | Highest positive funding, most negative funding and highest 24h volume Hyperliquid perps |
| `analyse_crypto_candles` | `exchange`, `symbol`, `interval`, `limit` (2-200, default 24) | Open/close change, high/low range, VWAP, average bar range (bps), realised volatility (bps) |
| `prepare_or_place_limit_order` | `exchange`, `symbol`, `side`, `size`, `price`, `dryRun` | Typed Siebly SDK request (dry run) or the exchange response |

All schemas are strict, so optional inputs are nullable. Symbols are passed as a base asset (`BTC`, `eth`, `SOL-PERP`, `btc-usdt`) and mapped to each venue's market format for you.

## Install

```bash
npm install crypto-openai-agent-tools @openai/agents
```

Or from source:

```bash
git clone https://github.com/harbourlark/crypto-openai-agent-tools.git
cd crypto-openai-agent-tools
npm install
npm test
```

Requires Node.js 20 or later. Running an agent needs `OPENAI_API_KEY`; the tools themselves, `npm test` and `npm run smoke` do not.

## Quick start with `@openai/agents`

```ts
import { run } from "@openai/agents";
import { createCryptoMarketAgent } from "crypto-openai-agent-tools";

const agent = createCryptoMarketAgent({
  model: "gpt-4.1-mini",
  exchanges: ["hyperliquid", "binance", "bybit", "okx"], // default subset when the model passes null
  timeoutMs: 8_000,
});

const result = await run(
  agent,
  "Compare the BTC spread across exchanges and rank the top Hyperliquid funding extremes.",
);
console.log(result.finalOutput);
```

### Bring your own Agent

```ts
import { Agent } from "@openai/agents";
import { createCryptoAgentTools } from "crypto-openai-agent-tools";

const agent = new Agent({
  name: "Research desk",
  instructions: "Always call a tool for live prices and analytics. No investment advice.",
  tools: createCryptoAgentTools({ includeOrderTool: false }),
});
```

### Pure zero-network analytics subpath

Import the analytics helpers directly without pulling in `@openai/agents` or exchange network clients:

```ts
import {
  computeOrderBookImbalance,
  summariseCrossExchangeSpread,
  summariseCandles,
  rankHyperliquidFundingExtremes,
} from "crypto-openai-agent-tools/analytics";
```

### Call the data layer directly

```ts
import { fetchTicker, fetchCandles, fetchHyperliquidPerps, clearClientCache } from "crypto-openai-agent-tools";

const hl = await fetchTicker("hyperliquid", "BTC");
const candles = await fetchCandles({ exchange: "kraken", symbol: "ETH", interval: "4h", limit: 50 });
const funding = await fetchHyperliquidPerps(["BTC", "ETH", "SOL"]);
clearClientCache(); // optional: drop the cached Siebly clients
```

## API reference

| Export | Description |
| --- | --- |
| `createCryptoMarketAgent(options?)` | Ready-to-run `Agent` with all 10 tools and `DEFAULT_INSTRUCTIONS` |
| `createCryptoAgentTools(options?)` | Array of the 10 tools (9 with `includeOrderTool: false`, 6 with `includeAnalyticsTools: false`) |
| `createTickerTool(options?)`, `createMarketsTool(options?)`, `createCrossExchangeSpreadTool(options?)` | Multi-exchange tools accepting `MarketToolOptions` |
| `createOrderBookTool()`, `createCandlesTool()`, `createHyperliquidFundingTool()` | Live market data tools |
| `createOrderBookImbalanceTool()`, `createHyperliquidFundingExtremesTool()`, `createCandleSummaryTool()` | Live analytics tools |
| `createLimitOrderTool(options?)` | Guarded order tool accepting `PlaceLimitOrderOptions` |
| `computeOrderBookImbalance`, `summariseCrossExchangeSpread`, `summariseCandles`, `rankHyperliquidFundingExtremes` | Pure zero-network analytics (also exported from `crypto-openai-agent-tools/analytics`) |
| `fetchTicker`, `fetchExchangeOrderBook`, `fetchCandles`, `fetchMarkets`, `inspectBase`, `searchMarkets`, `fetchHyperliquidPerps` | Data functions used by the tools |
| `prepareLimitOrder`, `placeLimitOrder`, `submitPreparedOrder` | Order helpers built on each SDK's exported request types |
| `getPublicClient(key)`, `clearClientCache()` | Lazy cached public Siebly REST clients |
| `resolveExchanges`, `assertSymbol`, `isExchangeId`, `ALL_EXCHANGES`, `INTERVALS` | Validation helpers and constants |

### Options

| Option | Type | Default | Applies to |
| --- | --- | --- | --- |
| `exchanges` | `ExchangeId[]` | all 10 | ticker, markets and cross-exchange spread tools when the model passes `null` (validated and deduplicated) |
| `timeoutMs` | `number` (100-120000) | `12000` | per-exchange timeout for multi-exchange calls |
| `includeOrderTool` | `boolean` | `true` | `createCryptoAgentTools` / `createCryptoMarketAgent` |
| `includeAnalyticsTools` | `boolean` | `true` | `createCryptoAgentTools` / `createCryptoMarketAgent` |
| `credentials` | `ExchangeCredentials` | none | order submission only |
| `maxNotionalUsd` | `number` | `100` | order tool hard cap |
| `maxDistanceFromMidBps` | `number` (1-5000) | `1000` | rejects prices too far from the live mid |
| `name`, `model`, `instructions` | `string` | | `createCryptoMarketAgent` |

Invalid input (blank symbols, unknown exchanges, out-of-range numbers, notional over the cap) throws a clear error that the agent runner returns to the model, so it can correct the call.

## Siebly SDK matrix (all 10 exchanges)

| Exchange | Siebly SDK (npm) | GitHub | Market used |
| --- | --- | --- | --- |
| Hyperliquid | [`@siebly/hyperliquid-api`](https://www.npmjs.com/package/@siebly/hyperliquid-api) | [sieblyio/hyperliquid-api](https://github.com/sieblyio/hyperliquid-api) | Perps (`BTC`), docs: [docs.siebly.com/hyperliquid](https://docs.siebly.com/hyperliquid/) |
| Binance | [`binance`](https://www.npmjs.com/package/binance) | [sieblyio/binance](https://github.com/sieblyio/binance) | Spot (`BTCUSDT`) |
| Bybit | [`bybit-api`](https://www.npmjs.com/package/bybit-api) | [sieblyio/bybit-api](https://github.com/sieblyio/bybit-api) | Spot (`BTCUSDT`) |
| OKX | [`okx-api`](https://www.npmjs.com/package/okx-api) | [sieblyio/okx-api](https://github.com/sieblyio/okx-api) | Spot (`BTC-USDT`) |
| Bitget | [`bitget-api`](https://www.npmjs.com/package/bitget-api) | [sieblyio/bitget-api](https://github.com/sieblyio/bitget-api) | Spot (`BTCUSDT`) |
| KuCoin | [`kucoin-api`](https://www.npmjs.com/package/kucoin-api) | [sieblyio/kucoin-api](https://github.com/sieblyio/kucoin-api) | Spot (`BTC-USDT`) |
| Gate.io | [`gateio-api`](https://www.npmjs.com/package/gateio-api) | [sieblyio/gateio-api](https://github.com/sieblyio/gateio-api) | Spot (`BTC_USDT`) |
| Coinbase | [`coinbase-api`](https://www.npmjs.com/package/coinbase-api) | [sieblyio/coinbase-api](https://github.com/sieblyio/coinbase-api) | Advanced Trade (`BTC-USD`) |
| Kraken | [`@siebly/kraken-api`](https://www.npmjs.com/package/@siebly/kraken-api) | [sieblyio/kraken-api](https://github.com/sieblyio/kraken-api) | Spot (`XXBTZUSD`) |
| HTX | [`@siebly/htx-api`](https://www.npmjs.com/package/@siebly/htx-api) | [sieblyio/htx-api](https://github.com/sieblyio/htx-api) | Spot (`btcusdt`), USDT-M futures for candles |

Docs for every SDK live at [docs.siebly.com](https://docs.siebly.com/). Project home: [siebly.io](https://siebly.io) and [siebly.com](https://siebly.com).

## Orders and security

The order tool is a dry run unless the model passes `dryRun: false` **and** you configured credentials. Every order is checked against a USD notional cap and the live mid price before any request is built.

```ts
const agent = createCryptoMarketAgent({
  maxNotionalUsd: 25,
  credentials: {
    hyperliquid: { privateKey: process.env.HL_AGENT_PRIVATE_KEY!, accountAddress: process.env.HL_ACCOUNT! },
    binance: { apiKey: process.env.BINANCE_KEY!, apiSecret: process.env.BINANCE_SECRET! },
  },
});
```

- **Hyperliquid**: use a dedicated API wallet (agent wallet) approved from your main account, never your main wallet private key. Set `accountAddress` to the main account the agent wallet trades for, and revoke the agent wallet when you no longer need it. See [docs.siebly.com/hyperliquid](https://docs.siebly.com/hyperliquid/).
- **Centralised exchanges**: always enable a strict IP whitelist on every API key, and grant only the minimum permissions needed (read plus spot trade). Never enable withdrawals on keys used by an agent.
- Keep keys in environment variables or a secrets manager, never in prompts, tool inputs or source control.
- Keep `maxNotionalUsd` small and prefer `includeOrderTool: false` for research-only agents.

See [SECURITY.md](./SECURITY.md).

## Tests and live smoke check (no keys)

```bash
npm test       # zero-network unit tests for analytics, tool composition and validation
npm run smoke  # live mainnet FunctionTool.invoke() checks across all 10 exchanges
```

`npm run smoke` runs all 10 tools through `FunctionTool.invoke()` against live mainnet public data: tickers and candles on all 10 exchanges, Hyperliquid and Binance order books, markets lookup, Hyperliquid funding, all 4 analytics tools, dry-run orders, plus rejection checks for blank symbols, unknown exchanges, out-of-range limits, the notional cap and the distance-from-mid guardrail. No OpenAI or exchange keys needed.

## Troubleshooting

| Symptom | Fix |
| --- | --- |
| One exchange missing from a ticker result | Check the `errors` array: the venue may be geo-restricted from your network or slow. Raise `timeoutMs` or pass an `exchanges` subset |
| `Unknown exchange "..."` | Use one of `hyperliquid, binance, bybit, okx, bitget, kucoin, gateio, coinbase, kraken, htx` |
| `No order book returned for ...` | The asset is not listed on that venue against the default quote |
| `Order notional ... exceeds maxNotionalUsd` | Working as intended; raise the cap deliberately if needed |
| `No credentials configured for ...` | Pass `credentials` to `createCryptoAgentTools` or `createCryptoMarketAgent` |

## Related projects

- [crypto-ai-sdk-tools](https://github.com/harbourlark/crypto-ai-sdk-tools): the same market data for the Vercel AI SDK
- [crypto-exchange-mcp-server](https://github.com/harbourlark/crypto-exchange-mcp-server) and [hyperliquid-api-mcp](https://github.com/harbourlark/hyperliquid-api-mcp): MCP servers for Claude, Cursor and VS Code
- [hyperliquid-live-chart](https://github.com/harbourlark/hyperliquid-live-chart) and [chartjs-crypto-live](https://github.com/harbourlark/chartjs-crypto-live): live charting starters
- [tradingview-crypto-webhook](https://github.com/harbourlark/tradingview-crypto-webhook): TradingView alerts to orders

## Contributing

See [CONTRIBUTING.md](./CONTRIBUTING.md) and [CHANGELOG.md](./CHANGELOG.md).

## Licence

MIT. Not financial advice. Market data is provided by each exchange through the Siebly SDKs.
