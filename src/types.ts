export const ALL_EXCHANGES = [
  "hyperliquid",
  "binance",
  "bybit",
  "okx",
  "bitget",
  "kucoin",
  "gateio",
  "coinbase",
  "kraken",
  "htx",
] as const;

export type ExchangeId = (typeof ALL_EXCHANGES)[number];

export interface ExchangeDescriptor {
  id: ExchangeId;
  name: string;
  marketFormat: string;
  sdk: string;
  capabilities: readonly string[];
}

export interface BookLevel {
  price: number;
  size: number;
}

export interface NormalizedOrderBook {
  exchange: ExchangeId;
  market: string;
  symbol: string;
  bids: BookLevel[];
  asks: BookLevel[];
  latencyMs: number;
  timestampMs: number;
}

export interface ExchangeTicker {
  exchange: ExchangeId;
  market: string;
  bestBid: number;
  bestAsk: number;
  midPrice: number;
  spreadBps: number;
  latencyMs: number;
}

export interface HyperliquidPerpSnapshot {
  coin: string;
  midPrice: number | null;
  markPrice: number;
  oraclePrice: number;
  fundingRate1h: number;
  fundingRateAnnualisedPct: number;
  openInterest: number;
  dayNotionalVolumeUsd: number;
}

export const INTERVALS = ["1m", "5m", "15m", "1h", "4h", "1d"] as const;

export type CandleInterval = (typeof INTERVALS)[number];

export interface Candle {
  exchange: ExchangeId;
  symbol: string;
  interval: CandleInterval;
  timestamp: number;
  isoTime: string;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

export interface FetchCandlesOptions {
  exchange: ExchangeId;
  symbol: string;
  quote?: string;
  interval?: CandleInterval;
  limit?: number;
}

export interface MarketSpec {
  exchange: ExchangeId;
  marketType: "spot" | "perp";
  symbol: string;
  base: string;
  quote: string;
  status: string;
  tickSize: string;
  stepSize: string;
  minSize: string;
  maxLeverage?: number;
}

export interface ExchangeError {
  exchange: ExchangeId;
  message: string;
}

export interface FetchMarketsResult {
  markets: MarketSpec[];
  errors: ExchangeError[];
  fetchedAt: string;
}

export interface FetchMarketsOptions {
  exchanges?: ExchangeId[];
  timeoutMs?: number;
}

/** API key credentials for a centralised exchange. Use strict IP whitelists and trade-only permissions. */
export interface ApiKeyCredentials {
  apiKey: string;
  apiSecret: string;
  /** Required by OKX, Bitget and KuCoin. */
  passphrase?: string;
}

/** Hyperliquid signing credentials. Prefer a dedicated API wallet (agent key) over a main wallet key. */
export interface HyperliquidCredentials {
  privateKey: string;
  accountAddress?: string;
}

export interface ExchangeCredentials {
  hyperliquid?: HyperliquidCredentials;
  binance?: ApiKeyCredentials;
  bybit?: ApiKeyCredentials;
  okx?: ApiKeyCredentials;
  bitget?: ApiKeyCredentials;
  kucoin?: ApiKeyCredentials;
  gateio?: ApiKeyCredentials;
  coinbase?: ApiKeyCredentials;
  kraken?: ApiKeyCredentials;
  htx?: ApiKeyCredentials;
}

export type OrderSide = "buy" | "sell";

export interface LimitOrderInput {
  exchange: ExchangeId;
  symbol: string;
  side: OrderSide;
  /** Order size in base asset units. */
  size: number;
  /** Limit price in quote units (USD, USDT or USDC depending on venue). */
  price: number;
  dryRun?: boolean;
}

export interface LimitOrderResult {
  exchange: ExchangeId;
  market: string;
  side: OrderSide;
  size: string;
  price: string;
  notionalUsd: number;
  referenceMidPrice: number;
  distanceFromMidBps: number;
  maxNotionalUsd: number;
  dryRun: boolean;
  /** The typed SDK request that is (or would be) submitted. */
  request: Record<string, unknown>;
  response?: unknown;
}
