import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  computeOrderBookImbalance,
  rankHyperliquidFundingExtremes,
  summariseCandles,
  summariseCrossExchangeSpread,
} from "../dist/analytics.js";
import {
  ALL_EXCHANGES,
  assertSymbol,
  createCryptoAgentTools,
  createCryptoMarketAgent,
  resolveExchanges,
} from "../dist/index.js";

describe("crypto-openai-agent-tools/analytics", () => {
  it("computes order book imbalance and directional pressure", () => {
    const book = {
      exchange: "hyperliquid",
      market: "BTC",
      symbol: "BTC",
      bids: [
        { price: 100_000, size: 3.0 },
        { price: 99_990, size: 2.0 },
      ],
      asks: [
        { price: 100_010, size: 1.0 },
        { price: 100_020, size: 1.0 },
      ],
      latencyMs: 12,
      timestampMs: 1_766_300_000_000,
    };
    const res = computeOrderBookImbalance(book, 2);
    assert.equal(res.exchange, "hyperliquid");
    assert.equal(res.levelsAnalysed, 2);
    assert.equal(res.midPrice, 100_005);
    assert.equal(res.bidVolume, 5);
    assert.equal(res.askVolume, 2);
    assert.ok(res.volumeImbalance > 0.4);
    assert.equal(res.pressure, "bid-heavy");
    assert.throws(() => computeOrderBookImbalance(book, 0), /levels must be an integer/);
  });

  it("summarises cross-exchange spread, dispersion and crossed books", () => {
    const tickers = [
      { exchange: "hyperliquid", market: "BTC", bestBid: 100_020, bestAsk: 100_030, midPrice: 100_025, spreadBps: 1.0, latencyMs: 10 },
      { exchange: "binance", market: "BTCUSDT", bestBid: 100_000, bestAsk: 100_005, midPrice: 100_002.5, spreadBps: 0.5, latencyMs: 15 },
      { exchange: "kraken", market: "XXBTZUSD", bestBid: 99_990, bestAsk: 100_010, midPrice: 100_000, spreadBps: 2.0, latencyMs: 20 },
    ];
    const summary = summariseCrossExchangeSpread(tickers);
    assert.equal(summary.venueCount, 3);
    assert.equal(summary.bestBidVenue, "hyperliquid");
    assert.equal(summary.bestAskVenue, "binance");
    assert.equal(summary.crossed, true);
    assert.ok(summary.crossVenueSpreadBps > 0);
    assert.equal(summary.tightestVenue, "binance");
    assert.equal(summary.widestVenue, "kraken");
    assert.equal(summary.medianMid, 100_002.5);
    assert.throws(() => summariseCrossExchangeSpread([]), /At least one valid ExchangeTicker/);
  });

  it("summarises OHLCV candles into return, VWAP and realised volatility", () => {
    const candles = [
      { exchange: "binance", symbol: "BTC", interval: "1h", timestamp: 2000, isoTime: "2026-12-22T01:00:00.000Z", open: 102, high: 106, low: 101, close: 105, volume: 20 },
      { exchange: "binance", symbol: "BTC", interval: "1h", timestamp: 1000, isoTime: "2026-12-22T00:00:00.000Z", open: 100, high: 103, low: 99, close: 102, volume: 10 },
      { exchange: "binance", symbol: "BTC", interval: "1h", timestamp: 3000, isoTime: "2026-12-22T02:00:00.000Z", open: 105, high: 110, low: 104, close: 108, volume: 30 },
    ];
    const summary = summariseCandles(candles);
    assert.equal(summary.count, 3);
    assert.equal(summary.open, 100);
    assert.equal(summary.close, 108);
    assert.equal(summary.high, 110);
    assert.equal(summary.low, 99);
    assert.equal(summary.change, 8);
    assert.equal(summary.changePct, 8);
    assert.equal(summary.totalVolume, 60);
    assert.ok(summary.vwap > 103 && summary.vwap < 107);
    assert.ok(summary.realisedVolatilityBps > 0);
    assert.throws(() => summariseCandles([]), /At least one candle/);
  });

  it("ranks Hyperliquid funding extremes and highest volume perps", () => {
    const perps = [
      { coin: "BTC", midPrice: 100_000, markPrice: 100_000, oraclePrice: 100_000, fundingRate1h: 0.0000125, fundingRateAnnualisedPct: 10.95, openInterest: 50_000, dayNotionalVolumeUsd: 2_000_000_000 },
      { coin: "SOL", midPrice: 200, markPrice: 200, oraclePrice: 200, fundingRate1h: 0.00005, fundingRateAnnualisedPct: 43.8, openInterest: 10_000, dayNotionalVolumeUsd: 800_000_000 },
      { coin: "DOGE", midPrice: 0.3, markPrice: 0.3, oraclePrice: 0.3, fundingRate1h: -0.00003, fundingRateAnnualisedPct: -26.28, openInterest: 5_000, dayNotionalVolumeUsd: 400_000_000 },
      { coin: "ARB", midPrice: 1.0, markPrice: 1.0, oraclePrice: 1.0, fundingRate1h: -0.00001, fundingRateAnnualisedPct: -8.76, openInterest: 2_000, dayNotionalVolumeUsd: 100_000_000 },
    ];
    const ranked = rankHyperliquidFundingExtremes(perps, 2);
    assert.equal(ranked.totalPerps, 4);
    assert.equal(ranked.positiveCount, 2);
    assert.equal(ranked.negativeCount, 2);
    assert.equal(ranked.highestPositive[0]?.coin, "SOL");
    assert.equal(ranked.mostNegative[0]?.coin, "DOGE");
    assert.equal(ranked.highestVolume[0]?.coin, "BTC");
    assert.throws(() => rankHyperliquidFundingExtremes(perps, 0), /topN must be an integer/);
  });
});

describe("toolset composition and validation", () => {
  it("builds 10 tools by default and respects include flags", () => {
    assert.equal(ALL_EXCHANGES.length, 10);
    const full = createCryptoAgentTools();
    assert.equal(full.length, 10);
    const noOrder = createCryptoAgentTools({ includeOrderTool: false });
    assert.equal(noOrder.length, 9);
    const noAnalytics = createCryptoAgentTools({ includeAnalyticsTools: false });
    assert.equal(noAnalytics.length, 6);
    const agent = createCryptoMarketAgent();
    assert.equal(agent.tools.length, 10);
  });

  it("validates and deduplicates exchange lists and symbols", () => {
    assert.deepEqual(resolveExchanges(["hyperliquid", "BINANCE", "hyperliquid"]), ["hyperliquid", "binance"]);
    assert.throws(() => resolveExchanges(["unknown-venue"]), /Unknown exchange/);
    assert.equal(assertSymbol(" btc-usdt "), "btc-usdt");
    assert.throws(() => assertSymbol("   "), /symbol/);
  });
});
