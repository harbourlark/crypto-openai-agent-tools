import { RunContext, type FunctionTool } from "@openai/agents";
import {
  ALL_EXCHANGES,
  createCandlesTool,
  createCandleSummaryTool,
  createCrossExchangeSpreadTool,
  createCryptoMarketAgent,
  createHyperliquidFundingExtremesTool,
  createHyperliquidFundingTool,
  createLimitOrderTool,
  createMarketsTool,
  createOrderBookImbalanceTool,
  createOrderBookTool,
  createTickerTool,
  clearClientCache,
  fetchCandles,
  fetchTicker,
  placeLimitOrder,
  resolveExchanges,
  type ExchangeTicker,
} from "../index.js";

// Live mainnet smoke test: every call goes through FunctionTool.invoke() with a RunContext, as the agent runner does.
const ctx = new RunContext();
let failures = 0;
function check(label: string, ok: boolean, detail: string): void {
  if (!ok) failures++;
  console.log((ok ? "PASS " : "FAIL ") + label + ": " + detail);
}
async function call<T>(t: FunctionTool<unknown, never, unknown>, input: object): Promise<T> {
  const out = await t.invoke(ctx, JSON.stringify(input));
  if (typeof out !== "string") throw new Error("Unexpected tool output");
  try {
    return JSON.parse(out) as T;
  } catch {
    throw new Error(out);
  }
}

const agent = createCryptoMarketAgent();
check("agent", agent.tools.length === 10, agent.tools.map((t) => t.name).join(", "));

const ticker = await call<{ tickers: ExchangeTicker[]; errors: { exchange: string; message: string }[] }>(
  createTickerTool(), { symbol: "BTC", exchanges: null });
for (const t of ticker.tickers) check("ticker " + t.exchange, t.midPrice > 0, t.market + " mid " + t.midPrice + " spread " + t.spreadBps + " bps (" + t.latencyMs + " ms)");
for (const e of ticker.errors) check("ticker " + e.exchange, false, e.message);
console.log("get_crypto_ticker: " + ticker.tickers.length + "/" + ALL_EXCHANGES.length + " exchanges");

for (const exchange of ["hyperliquid", "binance"] as const) {
  const book = await call<{ market: string; midPrice: number; spreadBps: number; bids: unknown[]; asks: unknown[] }>(
    createOrderBookTool(), { exchange, symbol: "ETH", depth: 5 });
  check("orderbook " + exchange, book.bids.length > 0 && book.asks.length > 0, book.market + " mid " + book.midPrice + " spread " + book.spreadBps + " bps");
}

let candleOk = 0;
for (const exchange of ALL_EXCHANGES) {
  try {
    const res = await call<{ candles: { close: number }[] }>(createCandlesTool(), { exchange, symbol: "BTC", interval: "1h", limit: 5 });
    const ok = res.candles.length > 0;
    if (ok) candleOk++;
    check("candles " + exchange, ok, res.candles.length + " candles, last close " + res.candles.at(-1)?.close);
  } catch (err) {
    check("candles " + exchange, false, err instanceof Error ? err.message : String(err));
  }
}
console.log("get_crypto_candles: " + candleOk + "/" + ALL_EXCHANGES.length + " exchanges");

const markets = await call<{ markets: { exchange: string; symbol: string }[] }>(
  createMarketsTool(), { base: "BTC", query: null, exchanges: null, limit: null });
check("markets BTC", markets.markets.length > 0, markets.markets.length + " primary markets: " + markets.markets.map((m) => m.exchange + ":" + m.symbol).join(", "));

const funding = await call<{ perps: { coin: string; fundingRateAnnualisedPct: number; openInterest: number; markPrice: number }[] }>(
  createHyperliquidFundingTool(), { coins: ["BTC", "ETH", "SOL"], limit: null });
for (const p of funding.perps) check("funding " + p.coin, p.markPrice > 0, "mark " + p.markPrice + " funding " + p.fundingRateAnnualisedPct + "% APR OI " + p.openInterest);

// Analytics tools (v0.2.0)
const imbalance = await call<{ pressure: string; volumeImbalance: number; midPrice: number }>(
  createOrderBookImbalanceTool(), { exchange: "hyperliquid", symbol: "BTC", levels: 10 });
check("analytics orderbook imbalance", imbalance.midPrice > 0, "HL BTC " + imbalance.pressure + " (vol imb " + imbalance.volumeImbalance + ")");

const spread = await call<{ summary: { venueCount: number; bestBidVenue: string; bestAskVenue: string; midDispersionBps: number } }>(
  createCrossExchangeSpreadTool(), { symbol: "ETH", exchanges: ["hyperliquid", "binance", "bybit", "okx"] });
check("analytics cross-exchange spread", spread.summary.venueCount >= 3, spread.summary.venueCount + " venues, best bid " + spread.summary.bestBidVenue + ", best ask " + spread.summary.bestAskVenue + ", dispersion " + spread.summary.midDispersionBps + " bps");

const extremes = await call<{ totalPerps: number; highestPositive: { coin: string }[]; highestVolume: { coin: string }[] }>(
  createHyperliquidFundingExtremesTool(), { sampleSize: 30, topN: 3 });
check("analytics hyperliquid funding extremes", extremes.totalPerps >= 10 && extremes.highestVolume.length > 0, extremes.totalPerps + " perps scanned, top vol " + extremes.highestVolume[0]?.coin);

const candleSummary = await call<{ count: number; vwap: number; realisedVolatilityBps: number }>(
  createCandleSummaryTool(), { exchange: "hyperliquid", symbol: "BTC", interval: "1h", limit: 12 });
check("analytics candle summary", candleSummary.count === 12 && candleSummary.vwap > 0, "HL BTC 12x1h VWAP " + candleSummary.vwap + ", vol " + candleSummary.realisedVolatilityBps + " bps");

for (const exchange of ["hyperliquid", "binance"] as const) {
  const mid = ticker.tickers.find((t) => t.exchange === exchange)?.midPrice ?? 0;
  const order = await call<{ dryRun: boolean; notionalUsd: number; distanceFromMidBps: number; request: unknown }>(
    createLimitOrderTool({ maxNotionalUsd: 50 }),
    { exchange, symbol: "BTC", side: "buy", size: 0.0002, price: Math.round(mid * 0.97), dryRun: null });
  check("limit order dry run " + exchange, order.dryRun === true, "notional " + order.notionalUsd + " USD, " + order.distanceFromMidBps + " bps from mid, request " + JSON.stringify(order.request));
}

// Input validation and guardrail checks: each must be rejected before any order is sent.
async function rejects(label: string, run: () => Promise<unknown>): Promise<void> {
  try {
    await run();
    check("rejects " + label, false, "was accepted");
  } catch (err) {
    check("rejects " + label, true, err instanceof Error ? err.message : String(err));
  }
}
await rejects("blank symbol", () => fetchTicker("binance", "   "));
await rejects("unknown exchange", () => Promise.resolve(resolveExchanges(["binance", "nope"])));
await rejects("out-of-range candle limit", () => fetchCandles({ exchange: "hyperliquid", symbol: "BTC", limit: 0 }));
await rejects("notional over cap", () => placeLimitOrder({ exchange: "hyperliquid", symbol: "BTC", side: "buy", size: 1, price: 1000 }, { maxNotionalUsd: 50 }));
await rejects("price far from mid", () => placeLimitOrder({ exchange: "binance", symbol: "BTC", side: "buy", size: 0.00001, price: 1000 }, { maxNotionalUsd: 50 }));
const deduped = resolveExchanges(["binance", "BINANCE", "hyperliquid"]) ?? [];
check("dedupes exchanges", deduped.join(",") === "binance,hyperliquid", deduped.join(","));
clearClientCache();
const afterClear = await fetchTicker("hyperliquid", "BTC");
check("client cache reset", afterClear.midPrice > 0, "fresh Hyperliquid client mid " + afterClear.midPrice);

console.log(failures === 0 ? "\nAll smoke checks passed." : "\n" + failures + " smoke check(s) failed.");
process.exitCode = failures === 0 ? 0 : 1;
