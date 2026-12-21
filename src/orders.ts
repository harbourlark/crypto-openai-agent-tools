import {
  RestClient as HyperliquidClient,
  type SubmitOrderRequest as HyperliquidOrderRequest,
} from "@siebly/hyperliquid-api";
import { MainClient as BinanceClient, type NewSpotOrderParams } from "binance";
import { RestClientV5 as BybitClient, type OrderParamsV5 } from "bybit-api";
import { RestClient as OkxClient, type OrderRequest as OkxOrderRequest } from "okx-api";
import { RestClientV2 as BitgetClient, type SpotOrderRequestV2 } from "bitget-api";
import { SpotClient as KucoinSpotClient, type SubmitHFOrderRequest } from "kucoin-api";
import { RestClient as GateClient, type SubmitSpotOrderReq } from "gateio-api";
import { CBAdvancedTradeClient, type SubmitAdvTradeOrderRequest } from "coinbase-api";
import { SpotClient as KrakenSpotClient, type SpotSubmitOrderParams } from "@siebly/kraken-api";
import { SpotClient as HtxSpotClient, type SpotV1OrderPlaceReq } from "@siebly/htx-api";
import { fetchExchangeOrderBook, normalizeBase } from "./orderbook.js";
import { bookToTicker } from "./ticker.js";
import { assertPositive, assertRange, isExchangeId } from "./validation.js";
import type {
  ApiKeyCredentials,
  ExchangeCredentials,
  ExchangeId,
  LimitOrderInput,
  LimitOrderResult,
} from "./types.js";

export interface PlaceLimitOrderOptions {
  credentials?: ExchangeCredentials;
  /** Hard cap on order notional in USD. Defaults to 100. */
  maxNotionalUsd?: number;
  /** Reject limit prices further than this from the live mid. Defaults to 1000 bps (10%). */
  maxDistanceFromMidBps?: number;
}

type PreparedOrder =
  | { exchange: "hyperliquid"; market: string; request: HyperliquidOrderRequest }
  | { exchange: "binance"; market: string; request: NewSpotOrderParams<"LIMIT"> }
  | { exchange: "bybit"; market: string; request: OrderParamsV5 }
  | { exchange: "okx"; market: string; request: OkxOrderRequest }
  | { exchange: "bitget"; market: string; request: SpotOrderRequestV2 }
  | { exchange: "kucoin"; market: string; request: SubmitHFOrderRequest }
  | { exchange: "gateio"; market: string; request: SubmitSpotOrderReq }
  | { exchange: "coinbase"; market: string; request: SubmitAdvTradeOrderRequest }
  | { exchange: "kraken"; market: string; request: SpotSubmitOrderParams }
  | { exchange: "htx"; market: string; request: Omit<SpotV1OrderPlaceReq, "account-id"> };

function clientOrderId(): string {
  return `oa${Date.now()}${Math.floor(Math.random() * 1000)}`;
}

/** Builds the typed SDK request for a limit order without sending anything. */
export function prepareLimitOrder(
  exchange: ExchangeId,
  market: string,
  side: LimitOrderInput["side"],
  size: string,
  price: string,
): PreparedOrder {
  switch (exchange) {
    case "hyperliquid":
      return {
        exchange,
        market,
        request: {
          orders: [
            {
              a: market.replace(/-PERP$/, ""),
              b: side === "buy",
              p: price,
              s: size,
              r: false,
              t: { limit: { tif: "Gtc" } },
            },
          ],
          grouping: "na",
        },
      };
    case "binance":
      return {
        exchange,
        market,
        request: {
          symbol: market,
          side: side === "buy" ? "BUY" : "SELL",
          type: "LIMIT",
          timeInForce: "GTC",
          quantity: Number(size),
          price: Number(price),
        },
      };
    case "bybit":
      return {
        exchange,
        market,
        request: {
          category: "spot",
          symbol: market,
          side: side === "buy" ? "Buy" : "Sell",
          orderType: "Limit",
          qty: size,
          price,
          timeInForce: "GTC",
        },
      };
    case "okx":
      return {
        exchange,
        market,
        request: { instId: market, tdMode: "cash", side, ordType: "limit", sz: size, px: price },
      };
    case "bitget":
      return {
        exchange,
        market,
        request: { symbol: market, side, orderType: "limit", force: "gtc", size, price },
      };
    case "kucoin":
      return {
        exchange,
        market,
        request: { clientOid: clientOrderId(), symbol: market, side, type: "limit", size, price },
      };
    case "gateio":
      return {
        exchange,
        market,
        request: { currency_pair: market, side, type: "limit", amount: size, price, time_in_force: "gtc" },
      };
    case "coinbase":
      return {
        exchange,
        market,
        request: {
          client_order_id: clientOrderId(),
          product_id: market,
          side: side === "buy" ? "BUY" : "SELL",
          order_configuration: { limit_limit_gtc: { base_size: size, limit_price: price } },
        },
      };
    case "kraken":
      return {
        exchange,
        market,
        request: { pair: market, type: side, ordertype: "limit", volume: size, price },
      };
    case "htx":
      return {
        exchange,
        market,
        request: { symbol: market.toLowerCase(), type: side === "buy" ? "buy-limit" : "sell-limit", amount: size, price },
      };
  }
}

function requireKeys(exchange: ExchangeId, creds: ApiKeyCredentials | undefined): ApiKeyCredentials {
  if (!creds) {
    throw new Error(`No credentials configured for ${exchange}. Pass them via createCryptoAgentTools({ credentials }).`);
  }
  return creds;
}

/** Submits a prepared order through the matching Siebly SDK client. */
export async function submitPreparedOrder(
  order: PreparedOrder,
  credentials: ExchangeCredentials = {},
): Promise<unknown> {
  switch (order.exchange) {
    case "hyperliquid": {
      const creds = credentials.hyperliquid;
      if (!creds) throw new Error("No Hyperliquid credentials configured.");
      const client = new HyperliquidClient({ privateKey: creds.privateKey, accountAddress: creds.accountAddress });
      return client.submitOrder(order.request);
    }
    case "binance": {
      const c = requireKeys("binance", credentials.binance);
      return new BinanceClient({ api_key: c.apiKey, api_secret: c.apiSecret }).submitNewOrder(order.request);
    }
    case "bybit": {
      const c = requireKeys("bybit", credentials.bybit);
      return new BybitClient({ key: c.apiKey, secret: c.apiSecret }).submitOrder(order.request);
    }
    case "okx": {
      const c = requireKeys("okx", credentials.okx);
      return new OkxClient({ apiKey: c.apiKey, apiSecret: c.apiSecret, apiPass: c.passphrase ?? "" }).submitOrder(order.request);
    }
    case "bitget": {
      const c = requireKeys("bitget", credentials.bitget);
      return new BitgetClient({ apiKey: c.apiKey, apiSecret: c.apiSecret, apiPass: c.passphrase ?? "" }).spotSubmitOrder(order.request);
    }
    case "kucoin": {
      const c = requireKeys("kucoin", credentials.kucoin);
      return new KucoinSpotClient({ apiKey: c.apiKey, apiSecret: c.apiSecret, apiPassphrase: c.passphrase ?? "" }).submitHFOrder(order.request);
    }
    case "gateio": {
      const c = requireKeys("gateio", credentials.gateio);
      return new GateClient({ apiKey: c.apiKey, apiSecret: c.apiSecret }).submitSpotOrder(order.request);
    }
    case "coinbase": {
      const c = requireKeys("coinbase", credentials.coinbase);
      return new CBAdvancedTradeClient({ apiKey: c.apiKey, apiSecret: c.apiSecret }).submitOrder(order.request);
    }
    case "kraken": {
      const c = requireKeys("kraken", credentials.kraken);
      return new KrakenSpotClient({ apiKey: c.apiKey, apiSecret: c.apiSecret }).submitOrder(order.request);
    }
    case "htx": {
      const c = requireKeys("htx", credentials.htx);
      const client = new HtxSpotClient({ apiKey: c.apiKey, apiSecret: c.apiSecret });
      const accounts = await client.getAccounts();
      const spot = accounts.data.find((a) => a.type === "spot");
      if (!spot) throw new Error("No HTX spot account found for these credentials.");
      return client.submitOrder({ ...order.request, "account-id": spot.id });
    }
  }
}

function toDecimalString(value: number): string {
  return Number(value.toPrecision(12)).toString();
}

/**
 * Validates a limit order against a live reference price and the notional cap,
 * then either returns the dry-run payload or submits it via the Siebly SDK.
 */
export async function placeLimitOrder(
  input: LimitOrderInput,
  options: PlaceLimitOrderOptions = {},
): Promise<LimitOrderResult> {
  const maxNotionalUsd = assertPositive(options.maxNotionalUsd ?? 100, "maxNotionalUsd");
  const maxDistanceBps = assertRange(options.maxDistanceFromMidBps ?? 1000, 1, 5000, "maxDistanceFromMidBps");
  const dryRun = input.dryRun ?? true;

  if (!isExchangeId(input.exchange)) throw new Error(`Unknown exchange "${String(input.exchange)}".`);
  if (input.side !== "buy" && input.side !== "sell") throw new Error('side must be "buy" or "sell".');
  assertPositive(input.size, "size");
  assertPositive(input.price, "price");
  const notionalUsd = input.size * input.price;
  if (notionalUsd > maxNotionalUsd) {
    throw new Error(`Order notional ${notionalUsd.toFixed(2)} USD exceeds maxNotionalUsd ${maxNotionalUsd}.`);
  }

  const book = await fetchExchangeOrderBook(input.exchange, normalizeBase(input.symbol), 5);
  const ticker = bookToTicker(book);
  const distanceFromMidBps = Math.round(((input.price - ticker.midPrice) / ticker.midPrice) * 10_000 * 100) / 100;
  if (Math.abs(distanceFromMidBps) > maxDistanceBps) {
    throw new Error(`Limit price is ${distanceFromMidBps} bps from the live mid ${ticker.midPrice}; the limit is ${maxDistanceBps} bps.`);
  }

  const size = toDecimalString(input.size);
  const price = toDecimalString(input.price);
  const prepared = prepareLimitOrder(input.exchange, book.market, input.side, size, price);

  const result: LimitOrderResult = {
    exchange: input.exchange,
    market: book.market,
    side: input.side,
    size,
    price,
    notionalUsd: Math.round(notionalUsd * 100) / 100,
    referenceMidPrice: ticker.midPrice,
    distanceFromMidBps,
    maxNotionalUsd,
    dryRun,
    request: { ...prepared.request },
  };

  if (!dryRun) {
    result.response = await submitPreparedOrder(prepared, options.credentials);
  }
  return result;
}
