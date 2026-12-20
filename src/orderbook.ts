import { RestClient as HyperliquidClient } from "@siebly/hyperliquid-api";
import { MainClient as BinanceClient } from "binance";
import { RestClientV5 as BybitClient } from "bybit-api";
import { RestClient as OkxClient } from "okx-api";
import { RestClientV2 as BitgetClient } from "bitget-api";
import { SpotClient as KucoinSpotClient } from "kucoin-api";
import { RestClient as GateClient } from "gateio-api";
import { CBAdvancedTradeClient } from "coinbase-api";
import { SpotClient as KrakenSpotClient } from "@siebly/kraken-api";
import { SpotClient as HtxSpotClient } from "@siebly/htx-api";
import type {
  BookLevel,
  ExchangeDescriptor,
  ExchangeId,
  HyperliquidPerpSnapshot,
  NormalizedOrderBook,
} from "./types.js";

export const EXCHANGE_DESCRIPTORS: readonly ExchangeDescriptor[] = [
  {
    id: "hyperliquid",
    name: "Hyperliquid",
    marketFormat: "BTC-PERP",
    sdk: "@siebly/hyperliquid-api",
    capabilities: [
      "ticker",
      "orderbook",
      "candles",
      "markets",
      "perp_funding_and_oi",
      "limit_orders",
    ],
  },
  {
    id: "binance",
    name: "Binance",
    marketFormat: "BTCUSDT",
    sdk: "binance",
    capabilities: ["ticker", "orderbook", "candles", "markets", "limit_orders"],
  },
  {
    id: "bybit",
    name: "Bybit",
    marketFormat: "BTCUSDT",
    sdk: "bybit-api",
    capabilities: ["ticker", "orderbook", "candles", "markets", "limit_orders"],
  },
  {
    id: "okx",
    name: "OKX",
    marketFormat: "BTC-USDT",
    sdk: "okx-api",
    capabilities: ["ticker", "orderbook", "candles", "markets", "limit_orders"],
  },
  {
    id: "bitget",
    name: "Bitget",
    marketFormat: "BTCUSDT",
    sdk: "bitget-api",
    capabilities: ["ticker", "orderbook", "candles", "markets", "limit_orders"],
  },
  {
    id: "kucoin",
    name: "KuCoin",
    marketFormat: "BTC-USDT",
    sdk: "kucoin-api",
    capabilities: ["ticker", "orderbook", "candles", "markets", "limit_orders"],
  },
  {
    id: "gateio",
    name: "Gate.io",
    marketFormat: "BTC_USDT",
    sdk: "gateio-api",
    capabilities: ["ticker", "orderbook", "candles", "markets", "limit_orders"],
  },
  {
    id: "coinbase",
    name: "Coinbase",
    marketFormat: "BTC-USD",
    sdk: "coinbase-api",
    capabilities: ["ticker", "orderbook", "candles", "markets", "limit_orders"],
  },
  {
    id: "kraken",
    name: "Kraken",
    marketFormat: "XBTUSD",
    sdk: "@siebly/kraken-api",
    capabilities: ["ticker", "orderbook", "candles", "markets", "limit_orders"],
  },
  {
    id: "htx",
    name: "HTX",
    marketFormat: "btcusdt",
    sdk: "@siebly/htx-api",
    capabilities: ["ticker", "orderbook", "candles", "markets", "limit_orders"],
  },
];

function parseTupleLevels(
  rows: ReadonlyArray<ReadonlyArray<string | number>>,
): BookLevel[] {
  const levels: BookLevel[] = [];
  for (const row of rows) {
    const price = Number(row[0]);
    const size = Number(row[1]);
    if (Number.isFinite(price) && Number.isFinite(size) && price > 0 && size > 0) {
      levels.push({ price, size });
    }
  }
  return levels;
}

export function normalizeBase(symbol: string): string {
  return symbol
    .trim()
    .toUpperCase()
    .replace(/[-/_]?(USDT|USDC|USD|PERP)$/, "");
}

export async function fetchExchangeOrderBook(
  exchange: ExchangeId,
  rawSymbol: string,
  depth = 50,
): Promise<NormalizedOrderBook> {
  const base = normalizeBase(rawSymbol);
  const started = performance.now();

  switch (exchange) {
    case "hyperliquid": {
      const client = new HyperliquidClient();
      const book = await client.getOrderBook({ coin: base });
      if (!book || !book.levels) {
        throw new Error(`No order book returned for ${base} on Hyperliquid`);
      }
      const [rawBids, rawAsks] = book.levels;
      return {
        exchange,
        market: `${base}-PERP`,
        symbol: base,
        bids: rawBids.map((l) => ({ price: Number(l.px), size: Number(l.sz) })),
        asks: rawAsks.map((l) => ({ price: Number(l.px), size: Number(l.sz) })),
        latencyMs: Math.round(performance.now() - started),
        timestampMs: Date.now(),
      };
    }

    case "binance": {
      const client = new BinanceClient();
      const market = `${base}USDT`;
      const book = await client.getOrderBook({
        symbol: market,
        limit: Math.min(depth, 500),
      });
      return {
        exchange,
        market,
        symbol: base,
        bids: parseTupleLevels(book.bids),
        asks: parseTupleLevels(book.asks),
        latencyMs: Math.round(performance.now() - started),
        timestampMs: Date.now(),
      };
    }

    case "bybit": {
      const client = new BybitClient();
      const market = `${base}USDT`;
      const res = await client.getOrderbook({
        category: "spot",
        symbol: market,
        limit: Math.min(depth, 200),
      });
      return {
        exchange,
        market,
        symbol: base,
        bids: parseTupleLevels(res.result.b),
        asks: parseTupleLevels(res.result.a),
        latencyMs: Math.round(performance.now() - started),
        timestampMs: Date.now(),
      };
    }

    case "okx": {
      const client = new OkxClient();
      const market = `${base}-USDT`;
      const books = await client.getOrderBook({
        instId: market,
        sz: String(Math.min(depth, 400)),
      });
      const first = books[0];
      if (!first) {
        throw new Error(`No order book returned for ${market} on OKX`);
      }
      return {
        exchange,
        market,
        symbol: base,
        bids: parseTupleLevels(first.bids),
        asks: parseTupleLevels(first.asks),
        latencyMs: Math.round(performance.now() - started),
        timestampMs: Date.now(),
      };
    }

    case "bitget": {
      const client = new BitgetClient();
      const market = `${base}USDT`;
      const res = await client.getSpotOrderBookDepth({
        symbol: market,
        type: "step0",
        limit: String(Math.min(depth, 150)),
      });
      return {
        exchange,
        market,
        symbol: base,
        bids: parseTupleLevels(res.data.bids),
        asks: parseTupleLevels(res.data.asks),
        latencyMs: Math.round(performance.now() - started),
        timestampMs: Date.now(),
      };
    }

    case "kucoin": {
      const client = new KucoinSpotClient();
      const market = `${base}-USDT`;
      const res = await client.getOrderBookLevel100({ symbol: market });
      return {
        exchange,
        market,
        symbol: base,
        bids: parseTupleLevels(res.data.bids),
        asks: parseTupleLevels(res.data.asks),
        latencyMs: Math.round(performance.now() - started),
        timestampMs: Date.now(),
      };
    }

    case "gateio": {
      const client = new GateClient();
      const market = `${base}_USDT`;
      const book = await client.getSpotOrderBook({
        currency_pair: market,
        limit: Math.min(depth, 100),
      });
      return {
        exchange,
        market,
        symbol: base,
        bids: parseTupleLevels(book.bids),
        asks: parseTupleLevels(book.asks),
        latencyMs: Math.round(performance.now() - started),
        timestampMs: Date.now(),
      };
    }

    case "coinbase": {
      const client = new CBAdvancedTradeClient();
      const market = `${base}-USD`;
      const res = await client.getPublicProductBook({
        product_id: market,
        limit: Math.min(depth, 200),
      });
      return {
        exchange,
        market,
        symbol: base,
        bids: res.pricebook.bids.map((l) => ({
          price: Number(l.price),
          size: Number(l.size),
        })),
        asks: res.pricebook.asks.map((l) => ({
          price: Number(l.price),
          size: Number(l.size),
        })),
        latencyMs: Math.round(performance.now() - started),
        timestampMs: Date.now(),
      };
    }

    case "kraken": {
      const client = new KrakenSpotClient();
      const krakenBase = base === "BTC" ? "XBT" : base;
      const market = `${krakenBase}USD`;
      const res = await client.getOrderBook({
        pair: market,
        count: Math.min(depth, 500),
      });
      const pairKey = Object.keys(res.result)[0];
      if (!pairKey) {
        throw new Error(`No order book returned for ${market} on Kraken`);
      }
      const book = res.result[pairKey];
      return {
        exchange,
        market: pairKey,
        symbol: base,
        bids: parseTupleLevels(book.bids),
        asks: parseTupleLevels(book.asks),
        latencyMs: Math.round(performance.now() - started),
        timestampMs: Date.now(),
      };
    }

    case "htx": {
      const client = new HtxSpotClient();
      const market = `${base.toLowerCase()}usdt`;
      const res = await client.getMarketDepth({
        symbol: market,
        type: "step0",
        depth: 20,
      });
      return {
        exchange,
        market: market.toUpperCase(),
        symbol: base,
        bids: parseTupleLevels(res.tick.bids),
        asks: parseTupleLevels(res.tick.asks),
        latencyMs: Math.round(performance.now() - started),
        timestampMs: Date.now(),
      };
    }
  }
}

export async function fetchHyperliquidPerps(
  coins?: string[],
  limit = 15,
): Promise<HyperliquidPerpSnapshot[]> {
  const client = new HyperliquidClient();
  const [meta, contexts] = await client.getPerpAssetContexts();
  const wanted =
    coins && coins.length > 0
      ? new Set(coins.map((c) => normalizeBase(c)))
      : null;

  const rows: HyperliquidPerpSnapshot[] = [];
  for (let i = 0; i < meta.universe.length; i++) {
    const asset = meta.universe[i];
    const ctx = contexts[i];
    if (!asset || !ctx) continue;
    if (wanted && !wanted.has(asset.name.toUpperCase())) continue;

    const fundingRate1h = Number(ctx.funding);
    rows.push({
      coin: asset.name,
      midPrice: ctx.midPx ? Number(ctx.midPx) : null,
      markPrice: Number(ctx.markPx),
      oraclePrice: Number(ctx.oraclePx),
      fundingRate1h,
      fundingRateAnnualisedPct: Math.round(fundingRate1h * 24 * 365 * 100 * 100) / 100,
      openInterest: Number(ctx.openInterest),
      dayNotionalVolumeUsd: Math.round(Number(ctx.dayNtlVlm)),
    });
  }

  rows.sort((a, b) => b.dayNotionalVolumeUsd - a.dayNotionalVolumeUsd);
  return rows.slice(0, limit);
}

