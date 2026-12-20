# crypto-openai-agent-tools

Typed [OpenAI Agents SDK](https://github.com/openai/openai-agents-js) (`@openai/agents`) function tools for live crypto market data and guarded limit orders across 10 exchanges, led by Hyperliquid. Every request goes through the open-source [Siebly](https://siebly.io) TypeScript SDKs, so there are no hand-written REST calls, signing code or hardcoded endpoints in this repo.

Built and tested against `@openai/agents` 0.24 and `zod` 4 with `strict: true`.

## Tools

| Tool | What it returns |
| --- | --- |
| `get_crypto_ticker` | Live best bid, best ask, mid and spread across all 10 exchanges in one call |
| `get_crypto_orderbook` | Live L2 bids and asks, mid and spread for one exchange |
| `get_crypto_candles` | Live OHLCV candles (1m to 1d) |
| `get_crypto_markets` | Live markets and instruments: status, tick size, step size, minimum size, max leverage |
| `get_hyperliquid_funding` | Hyperliquid perp funding (hourly and annualised), open interest, mark, oracle and mid prices |
| `prepare_or_place_limit_order` | Validates a limit order against the live mid and a USD notional cap. Dry run by default |

All tool schemas are strict: optional inputs are nullable, and `null` means "use the default".

## Supported exchanges and SDKs

| Exchange | Siebly SDK | Market used |
| --- | --- | --- |
| Hyperliquid | [`@siebly/hyperliquid-api`](https://github.com/sieblyio/hyperliquid-api) | Perps (`BTC`) |
| Binance | [`binance`](https://github.com/sieblyio/binance) | Spot (`BTCUSDT`) |
| Bybit | [`bybit-api`](https://github.com/sieblyio/bybit-api) | Spot (`BTCUSDT`) |
| OKX | [`okx-api`](https://github.com/sieblyio/okx-api) | Spot (`BTC-USDT`) |
| Bitget | [`bitget-api`](https://github.com/sieblyio/bitget-api) | Spot (`BTCUSDT`) |
| KuCoin | [`kucoin-api`](https://github.com/sieblyio/kucoin-api) | Spot (`BTC-USDT`) |
| Gate.io | [`gateio-api`](https://github.com/sieblyio/gateio-api) | Spot (`BTC_USDT`) |
| Coinbase | [`coinbase-api`](https://github.com/sieblyio/coinbase-api) | Advanced Trade (`BTC-USD`) |
| Kraken | [`@siebly/kraken-api`](https://github.com/sieblyio/kraken-api) | Spot (`XBTUSD`) |
| HTX | [`@siebly/htx-api`](https://github.com/sieblyio/htx-api) | Spot (`btcusdt`) |

Symbols are passed as a base asset (`BTC`, `ETH`, `SOL`) and mapped to each venue's format for you.

## Install

```bash
git clone https://github.com/harbourlark/crypto-openai-agent-tools.git
cd crypto-openai-agent-tools
npm install
npm run build
```

Requires Node.js 20 or later. Public market data needs no exchange API keys. Running an agent needs `OPENAI_API_KEY`.

## Quick start: Agent and run()

```ts
import { run } from "@openai/agents";
import { createCryptoMarketAgent } from "crypto-openai-agent-tools";

const agent = createCryptoMarketAgent({ model: "gpt-4.1-mini" });

const result = await run(
  agent,
  "What are Hyperliquid funding rates for BTC and ETH, and how does the BTC mid compare across exchanges?",
);
console.log(result.finalOutput);
```

## Bring your own Agent

```ts
import { Agent, run } from "@openai/agents";
import { createCryptoAgentTools, createCandlesTool, createTickerTool } from "crypto-openai-agent-tools";

// Everything, including the dry-run order tool
const fullAgent = new Agent({
  name: "Market desk",
  instructions: "Use the tools for live data. Never guess prices.",
  tools: createCryptoAgentTools({ maxNotionalUsd: 50 }),
});

// Read-only: only the tools you pick
const readOnlyAgent = new Agent({
  name: "Read-only market data",
  instructions: "Answer with live data from the tools.",
  tools: [createTickerTool(), createCandlesTool()],
});

await run(readOnlyAgent, "Show the last 6 hourly BTC candles on Kraken and Coinbase.");
```

Pass `includeOrderTool: false` to `createCryptoAgentTools()` or `createCryptoMarketAgent()` for a toolset with no order tool at all.

## Calling a tool directly

Each tool is a standard `FunctionTool`, so you can call it without a model:

```ts
import { RunContext } from "@openai/agents";
import { createOrderBookTool } from "crypto-openai-agent-tools";

const out = await createOrderBookTool().invoke(
  new RunContext(),
  JSON.stringify({ exchange: "hyperliquid", symbol: "ETH", depth: 5 }),
);
console.log(JSON.parse(String(out)));
```

## The order tool and its guards

`prepare_or_place_limit_order` is included by default, and it always defaults to a dry run:

- `dryRun` is `true` unless the model passes `false` explicitly. A dry run returns the exact typed request object the Siebly SDK would send, without sending it.
- `maxNotionalUsd` (default 100) rejects any order whose size times price is above the cap.
- `maxDistanceFromMidBps` (default 1000, so 10%) rejects limit prices too far from the live mid, which catches typos and decimal slips.
- A live order is only sent when `dryRun` is `false` and credentials for that exchange were passed in.

```ts
import { createLimitOrderTool } from "crypto-openai-agent-tools";

const orderTool = createLimitOrderTool({
  maxNotionalUsd: 25,
  maxDistanceFromMidBps: 300,
  credentials: {
    hyperliquid: { privateKey: process.env.HL_API_WALLET_KEY!, accountAddress: process.env.HL_ACCOUNT! },
    binance: { apiKey: process.env.BINANCE_KEY!, apiSecret: process.env.BINANCE_SECRET! },
  },
});
```

For extra control, combine this with `needsApproval` and human review in your own runner setup.

## API key security

- Use strict IP whitelists on every exchange API key.
- Grant only the minimum permissions needed: read-only keys for market data agents, trade-only keys (never withdrawal) when orders are needed.
- On Hyperliquid, use a dedicated API wallet (agent wallet) for signing rather than your main wallet key.
- Keep keys in environment variables or a secret manager, never in prompts, tool inputs or source control.

## Live smoke test

```bash
npm run smoke
```

This calls every tool through `FunctionTool.invoke()` with a `RunContext` against live mainnet: tickers and candles on all 10 exchanges, order books on Hyperliquid and Binance, BTC markets, Hyperliquid funding, and dry-run orders on Hyperliquid and Binance. No keys are needed and nothing is sent.

## Links

- Siebly SDKs: [siebly.io](https://siebly.io) and [siebly.com](https://siebly.com)
- Docs: [docs.siebly.com](https://docs.siebly.com/), Hyperliquid guide at [docs.siebly.com/hyperliquid](https://docs.siebly.com/hyperliquid/)
- OpenAI Agents SDK for TypeScript: [openai/openai-agents-js](https://github.com/openai/openai-agents-js)

## Licence

MIT
