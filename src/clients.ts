import { RestClient as HyperliquidClient } from "@siebly/hyperliquid-api";
import { MainClient as BinanceClient } from "binance";
import { RestClientV5 as BybitClient } from "bybit-api";
import { RestClient as OkxClient } from "okx-api";
import { RestClientV2 as BitgetClient } from "bitget-api";
import { SpotClient as KucoinSpotClient } from "kucoin-api";
import { RestClient as GateClient } from "gateio-api";
import { CBAdvancedTradeClient } from "coinbase-api";
import { SpotClient as KrakenSpotClient } from "@siebly/kraken-api";
import { FuturesClient as HtxFuturesClient, SpotClient as HtxSpotClient } from "@siebly/htx-api";

// Public (unauthenticated) Siebly REST clients, created lazily on first use and reused across tool calls.
// Each SDK manages its own base URLs, signing and transport.
const factories = {
  hyperliquid: () => new HyperliquidClient(),
  binance: () => new BinanceClient(),
  bybit: () => new BybitClient(),
  okx: () => new OkxClient(),
  bitget: () => new BitgetClient(),
  kucoin: () => new KucoinSpotClient(),
  gateio: () => new GateClient(),
  coinbase: () => new CBAdvancedTradeClient(),
  kraken: () => new KrakenSpotClient(),
  htxSpot: () => new HtxSpotClient(),
  htxFutures: () => new HtxFuturesClient(),
};

type Factories = typeof factories;
export type PublicClientKey = keyof Factories;

const cache = new Map<PublicClientKey, unknown>();

/** Returns the cached public client for a venue, creating it on first use. */
export function getPublicClient<K extends PublicClientKey>(key: K): ReturnType<Factories[K]> {
  let client = cache.get(key) as ReturnType<Factories[K]> | undefined;
  if (!client) {
    client = factories[key]() as ReturnType<Factories[K]>;
    cache.set(key, client);
  }
  return client;
}

/** Drops every cached public client, for example after changing network settings or in tests. */
export function clearClientCache(): void {
  cache.clear();
}
