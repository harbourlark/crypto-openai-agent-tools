import { Agent, tool } from "@openai/agents";
import { z } from "zod";
import { fetchCandles } from "./candles.js";
import { inspectBase, searchMarkets } from "./markets.js";
import { fetchExchangeOrderBook, fetchHyperliquidPerps, normalizeBase } from "./orderbook.js";
import { assertRange, resolveExchanges } from "./validation.js";
import { placeLimitOrder, type PlaceLimitOrderOptions } from "./orders.js";
import { bookToTicker, fetchTicker } from "./ticker.js";
import { ALL_EXCHANGES, INTERVALS, type ExchangeId, type ExchangeTicker } from "./types.js";

// Strict function tool schemas: every field is required, so optional inputs are nullable and defaults apply in code.
const exchangeSchema = z.enum(ALL_EXCHANGES);

const symbolSchema = z
  .string()
  .min(1)
  .describe("Base asset, for example BTC, ETH or SOL. Quote suffixes such as USDT or -PERP are stripped.");

const exchangesSchema = z
  .array(exchangeSchema)
  .nullable()
  .describe("Subset of exchanges, or null for all 10.");

function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

/** Options shared by the read-only market data tools. */
export interface MarketToolOptions {
  /** Default exchange subset when the model passes null. Defaults to all 10. */
  exchanges?: readonly ExchangeId[];
  /** Per-exchange timeout for multi-exchange calls. Defaults to 12000 ms. */
  timeoutMs?: number;
}

function pickExchanges(requested: readonly string[] | null, defaults?: readonly ExchangeId[]): ExchangeId[] {
  return resolveExchanges(requested) ?? resolveExchanges(defaults) ?? [...ALL_EXCHANGES];
}

function resolveTimeout(timeoutMs: number | undefined): number {
  return assertRange(timeoutMs ?? 12_000, 100, 120_000, "timeoutMs");
}

export function createTickerTool(options: MarketToolOptions = {}) {
  const timeoutMs = resolveTimeout(options.timeoutMs);
  resolveExchanges(options.exchanges);
  return tool({
    name: "get_crypto_ticker",
    description:
      "Live best bid, best ask, mid price and spread (bps) for a crypto asset across Hyperliquid, Binance, Bybit, OKX, Bitget, KuCoin, Gate.io, Coinbase, Kraken and HTX.",
    parameters: z.object({ symbol: symbolSchema, exchanges: exchangesSchema }),
    async execute({ symbol, exchanges }) {
      const targets = pickExchanges(exchanges, options.exchanges);
      const base = normalizeBase(symbol);
      const settled = await Promise.allSettled(targets.map((ex) => fetchTicker(ex, base, timeoutMs)));
      const tickers: ExchangeTicker[] = [];
      const errors: { exchange: ExchangeId; message: string }[] = [];
      settled.forEach((s, i) => {
        const exchange = targets[i];
        if (!exchange) return;
        if (s.status === "fulfilled") tickers.push(s.value);
        else errors.push({ exchange, message: errorMessage(s.reason) });
      });
      return JSON.stringify({ symbol, tickers, errors });
    },
  });
}

export function createOrderBookTool() {
  return tool({
    name: "get_crypto_orderbook",
    description: "Live L2 order book (bids, asks, mid and spread) for one asset on one of 10 exchanges.",
    parameters: z.object({
      exchange: exchangeSchema,
      symbol: symbolSchema,
      depth: z.number().int().min(1).max(50).nullable().describe("Levels per side, or null for 10."),
    }),
    async execute({ exchange, symbol, depth }) {
      const levels = depth ?? 10;
      const book = await fetchExchangeOrderBook(exchange, symbol, levels);
      const ticker = bookToTicker(book);
      return JSON.stringify({
        exchange,
        market: book.market,
        midPrice: ticker.midPrice,
        spreadBps: ticker.spreadBps,
        bids: book.bids.slice(0, levels),
        asks: book.asks.slice(0, levels),
        latencyMs: book.latencyMs,
      });
    },
  });
}

export function createCandlesTool() {
  return tool({
    name: "get_crypto_candles",
    description: "Live OHLCV candles for one asset on one of 10 exchanges.",
    parameters: z.object({
      exchange: exchangeSchema,
      symbol: symbolSchema,
      interval: z.enum(INTERVALS).nullable().describe("Candle interval, or null for 1h."),
      limit: z.number().int().min(1).max(200).nullable().describe("Number of candles, or null for 24."),
    }),
    async execute({ exchange, symbol, interval, limit }) {
      const resolved = interval ?? "1h";
      const candles = await fetchCandles({ exchange, symbol, interval: resolved, limit: limit ?? 24 });
      return JSON.stringify({ exchange, symbol, interval: resolved, candles });
    },
  });
}

export function createMarketsTool(options: MarketToolOptions = {}) {
  const timeoutMs = resolveTimeout(options.timeoutMs);
  resolveExchanges(options.exchanges);
  return tool({
    name: "get_crypto_markets",
    description:
      "Live market and instrument lookup (symbol, status, tick size, step size, minimum size, max leverage) across 10 exchanges. Use base for one primary market per exchange, or query for a free-text search.",
    parameters: z.object({
      base: z.string().nullable().describe("Base asset to inspect, for example BTC, or null to search instead."),
      query: z.string().nullable().describe("Free-text symbol search, used when base is null."),
      exchanges: exchangesSchema,
      limit: z.number().int().min(1).max(100).nullable().describe("Maximum markets returned, or null for 20."),
    }),
    async execute({ base, query, exchanges, limit }) {
      const max = limit ?? 20;
      const scope = { exchanges: pickExchanges(exchanges, options.exchanges), timeoutMs };
      if (!base && !query?.trim()) throw new Error("Provide either base (for example BTC) or a non-blank query.");
      const result = base ? await inspectBase(base, scope) : await searchMarkets(query ?? "", { ...scope, limit: max });
      return JSON.stringify({ ...result, markets: result.markets.slice(0, max) });
    },
  });
}

export function createHyperliquidFundingTool() {
  return tool({
    name: "get_hyperliquid_funding",
    description:
      "Live Hyperliquid perpetual funding rates (hourly and annualised), open interest, mark, oracle and mid prices, sorted by 24h notional volume.",
    parameters: z.object({
      coins: z.array(z.string()).nullable().describe("Coins to include, for example [\"BTC\", \"ETH\"], or null for the top markets."),
      limit: z.number().int().min(1).max(100).nullable().describe("Maximum perps returned, or null for 15."),
    }),
    async execute({ coins, limit }) {
      return JSON.stringify({ perps: await fetchHyperliquidPerps(coins ?? undefined, limit ?? 15) });
    },
  });
}

export function createLimitOrderTool(options: PlaceLimitOrderOptions = {}) {
  return tool({
    name: "prepare_or_place_limit_order",
    description:
      "Validates a limit order against the live mid price and a USD notional cap. With dryRun true or null (the default) it returns the typed SDK request without sending it. With dryRun false and credentials configured it submits the order via the Siebly SDK.",
    parameters: z.object({
      exchange: exchangeSchema,
      symbol: symbolSchema,
      side: z.enum(["buy", "sell"]),
      size: z.number().positive().describe("Order size in base asset units."),
      price: z.number().positive().describe("Limit price in quote units."),
      dryRun: z.boolean().nullable().describe("Null or true prepares only. False submits when credentials exist."),
    }),
    async execute({ dryRun, ...input }) {
      return JSON.stringify(await placeLimitOrder({ ...input, dryRun: dryRun ?? true }, options));
    },
  });
}

export interface CryptoAgentToolsOptions extends PlaceLimitOrderOptions, MarketToolOptions {
  /** Include prepare_or_place_limit_order. Defaults to true; the tool itself still defaults to dry run. */
  includeOrderTool?: boolean;
}

/** Creates the full @openai/agents toolset. */
export function createCryptoAgentTools(options: CryptoAgentToolsOptions = {}) {
  const { includeOrderTool = true, exchanges, timeoutMs, ...orderOptions } = options;
  const marketOptions: MarketToolOptions = { exchanges, timeoutMs };
  const tools = [
    createTickerTool(marketOptions),
    createOrderBookTool(),
    createCandlesTool(),
    createMarketsTool(marketOptions),
    createHyperliquidFundingTool(),
  ];
  return includeOrderTool ? [...tools, createLimitOrderTool(orderOptions)] : tools;
}

export interface CryptoMarketAgentOptions extends CryptoAgentToolsOptions {
  name?: string;
  model?: string;
  instructions?: string;
}

export const DEFAULT_INSTRUCTIONS =
  "You answer questions about live crypto market data on Hyperliquid, Binance, Bybit, OKX, Bitget, KuCoin, Gate.io, Coinbase, Kraken and HTX. Always call a tool for prices, books, candles, markets or funding instead of guessing. Orders are prepared as dry runs unless the user explicitly asks to submit and credentials are configured. Do not give investment advice.";

/** Creates a ready-to-run Agent with the crypto toolset attached. */
export function createCryptoMarketAgent(options: CryptoMarketAgentOptions = {}) {
  const { name = "Crypto market agent", model, instructions = DEFAULT_INSTRUCTIONS, ...toolOptions } = options;
  return new Agent({
    name,
    instructions,
    tools: createCryptoAgentTools(toolOptions),
    ...(model ? { model } : {}),
  });
}
