# crypto-openai-agent-tools

[![CI](https://github.com/harbourlark/crypto-openai-agent-tools/actions/workflows/ci.yml/badge.svg)](https://github.com/harbourlark/crypto-openai-agent-tools/actions/workflows/ci.yml)
[![Node.js >=20](https://img.shields.io/badge/node-%3E%3D20-brightgreen.svg)](https://nodejs.org/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.9-blue.svg)](https://www.typescriptlang.org/)
[![OpenAI Agents SDK](https://img.shields.io/badge/%40openai%2Fagents-0.24-black.svg)](https://github.com/openai/openai-agents-js)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](./LICENSE)

Typed [OpenAI Agents SDK](https://github.com/openai/openai-agents-js) (`@openai/agents`) function tools in TypeScript for live **Hyperliquid** perpetuals and cross-exchange crypto market data across **10 exchanges**, plus a guarded limit order tool that runs as a dry run by default.

Every request goes through the open-source [Siebly](https://siebly.io) JavaScript and TypeScript SDKs, so this repo has no hand-written REST calls, signing code or hardcoded exchange endpoints. Public market data needs no exchange API keys.

## Architecture

```text
  @openai/agents  (Agent + run(), handoffs, Realtime or Voice agents)
                            |
                            v
        createCryptoMarketAgent() / createCryptoAgentTools(options?)
   +-------------------------------------------------------------+
   | 6 strict zod function tools                                 |
   |  ticker | orderbook | candles | markets | HL funding | order |
   +-------------------------------------------------------------+
   | validation: symbols, exchanges (deduped), numeric bounds,   |
   | notional cap, distance-from-mid guardrail, timeouts         |
   +-------------------------------------------------------------+
   | lazy per-exchange Siebly REST client cache (clearClientCache)|
   +-------------------------------------------------------------+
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
| `prepare_or_place_limit_order` | `exchange`, `symbol`, `side`, `size`, `price`, `dryRun` | Typed Siebly SDK request (dry run) or the exchange response |

All schemas are strict, so optional inputs are nullable. Symbols are passed as a base asset (`BTC`, `eth`, `SOL-PERP`, `btc-usdt`) and mapped to each venue's market format for you.

## Install

```bash
git clone https://github.com/harbourlark/crypto-openai-agent-tools.git
cd crypto-openai-agent-tools
npm install
npm run build
```

Requires Node.js 20 or later. Running an agent needs `OPENAI_API_KEY`; the tools themselves and `npm run smoke` do not.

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
  "Compare the BTC mid across exchanges and show Hyperliquid funding for BTC and ETH.",
);
console.log(result.finalOutput);
```

### Bring your own Agent

```ts
import { Agent } from "@openai/agents";
import { createCryptoAgentTools } from "crypto-openai-agent-tools";

const agent = new Agent({
  name: "Research desk",
  instructions: "Always call a tool for live prices. No investment advice.",
  tools: createCryptoAgentTools({ includeOrderTool: false }),
});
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
| `createCryptoMarketAgent(options?)` | Ready-to-run `Agent` with all tools and `DEFAULT_INSTRUCTIONS` |
| `createCryptoAgentTools(options?)` | Array of the 6 tools (or 5 with `includeOrderTool: false`) |
| `createTickerTool(options?)`, `createMarketsTool(options?)` | Multi-exchange tools accepting `MarketToolOptions` |
| `createOrderBookTool()`, `createCandlesTool()`, `createHyperliquidFundingTool()` | Single tools |
| `createLimitOrderTool(options?)` | Guarded order tool accepting `PlaceLimitOrderOptions` |
| `fetchTicker`, `fetchExchangeOrderBook`, `fetchCandles`, `fetchMarkets`, `inspectBase`, `searchMarkets`, `fetchHyperliquidPerps` | Data functions used by the tools |
| `prepareLimitOrder`, `placeLimitOrder`, `submitPreparedOrder` | Order helpers built on each SDK's exported request types |
| `getPublicClient(key)`, `clearClientCache()` | Lazy cached public Siebly REST clients |
| `resolveExchanges`, `assertSymbol`, `isExchangeId`, `ALL_EXCHANGES`, `INTERVALS` | Validation helpers and constants |

### Options

| Option | Type | Default | Applies to |
| --- | --- | --- | --- |
| `exchanges` | `ExchangeId[]` | all 10 | ticker and markets tools when the model passes `null` (validated and deduplicated) |
| `timeoutMs` | `number` (100-120000) | `12000` | per-exchange timeout for multi-exchange calls |
| `includeOrderTool` | `boolean` | `true` | `createCryptoAgentTools` / `createCryptoMarketAgent` |
| `credentials` | `ExchangeCredentials` | none | order submission only |
| `maxNotionalUsd` | `number` | `100` | order tool hard cap |
| `maxDistanceFromMidBps` | `number` (1-5000) | `1000` | rejects prices too far from the live mid |
| `name`, `model`, `instructions` | `string` | | `createCryptoMarketAgent` |

Invalid input (blank symbols, unknown exchanges, out-of-range numbers, notional over the cap) throws a clear error that the agent runner returns to the model, so it can correct the call.

## Siebly SDK matrix (all 10 exchanges)

| Exchange | Siebly SDK (npm) | GitHub | Market used |
| --- | --- | --- | --- |
| Hyperliquid | [`@siebly/hyperliquid-api`](https://www.npmjs.com/package/@siebly/hyperliquid-api) | [sieblyio/hyperliquid-api](https://github.com/sieblyio/hyperliquid-api) | Perps (`BTC`), docs: [docs.siebly.com/hyperliquid](https://docs.siebly.com/hyperliquid/) |
| Binance | [`binance`](https://www.npmjs.com/package/binance) | [tiagosiebler/binance](https://github.com/tiagosiebler/binance) | Spot (`BTCUSDT`) |
| Bybit | [`bybit-api`](https://www.npmjs.com/package/bybit-api) | [tiagosiebler/bybit-api](https://github.com/tiagosiebler/bybit-api) | Spot (`BTCUSDT`) |
| OKX | [`okx-api`](https://www.npmjs.com/package/okx-api) | [tiagosiebler/okx-api](https://github.com/tiagosiebler/okx-api) | Spot (`BTC-USDT`) |
| Bitget | [`bitget-api`](https://www.npmjs.com/package/bitget-api) | [tiagosiebler/bitget-api](https://github.com/tiagosiebler/bitget-api) | Spot (`BTCUSDT`) |
| KuCoin | [`kucoin-api`](https://www.npmjs.com/package/kucoin-api) | [tiagosiebler/kucoin-api](https://github.com/tiagosiebler/kucoin-api) | Spot (`BTC-USDT`) |
| Gate.io | [`gateio-api`](https://www.npmjs.com/package/gateio-api) | [tiagosiebler/gateio-api](https://github.com/tiagosiebler/gateio-api) | Spot (`BTC_USDT`) |
| Coinbase | [`coinbase-api`](https://www.npmjs.com/package/coinbase-api) | [tiagosiebler/coinbase-api](https://github.com/tiagosiebler/coinbase-api) | Advanced Trade (`BTC-USD`) |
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

## Live smoke test (no keys)

```bash
npm run smoke
```

Runs every tool through `FunctionTool.invoke()` against live mainnet public data: tickers and candles on all 10 exchanges, Hyperliquid and Binance order books, markets lookup, Hyperliquid funding, dry-run orders, plus rejection checks for blank symbols, unknown exchanges, out-of-range limits, the notional cap and the distance-from-mid guardrail. No OpenAI or exchange keys needed.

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
