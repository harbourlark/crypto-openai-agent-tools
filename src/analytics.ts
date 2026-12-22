import type { Candle, ExchangeId, ExchangeTicker, HyperliquidPerpSnapshot, NormalizedOrderBook } from "./types.js";

export type BookPressure = "bid-heavy" | "ask-heavy" | "balanced";

export interface OrderBookImbalance {
  exchange: ExchangeId;
  market: string;
  symbol: string;
  levelsAnalysed: number;
  bestBid: number;
  bestAsk: number;
  midPrice: number;
  spreadBps: number;
  bidVolume: number;
  askVolume: number;
  bidNotionalUsd: number;
  askNotionalUsd: number;
  /** (bidVolume - askVolume) / (bidVolume + askVolume) in [-1, 1]. */
  volumeImbalance: number;
  /** (bidNotionalUsd - askNotionalUsd) / (bidNotionalUsd + askNotionalUsd) in [-1, 1]. */
  notionalImbalance: number;
  pressure: BookPressure;
}

export interface CrossExchangeSpreadSummary {
  venueCount: number;
  bestBidVenue: ExchangeId;
  bestBid: number;
  bestAskVenue: ExchangeId;
  bestAsk: number;
  lowestMidVenue: ExchangeId;
  lowestMid: number;
  highestMidVenue: ExchangeId;
  highestMid: number;
  medianMid: number;
  /** ((highestMid - lowestMid) / medianMid) * 10_000. */
  midDispersionBps: number;
  /** ((bestBid - bestAsk) / medianMid) * 10_000. Positive means the cross-venue book is crossed. */
  crossVenueSpreadBps: number;
  crossed: boolean;
  tightestVenue: ExchangeId;
  tightestSpreadBps: number;
  widestVenue: ExchangeId;
  widestSpreadBps: number;
}

export interface CandleSummary {
  exchange: ExchangeId;
  symbol: string;
  interval: Candle["interval"];
  count: number;
  fromIso: string;
  toIso: string;
  open: number;
  close: number;
  high: number;
  low: number;
  change: number;
  changePct: number;
  totalVolume: number;
  vwap: number;
  averageRangeBps: number;
  realisedVolatilityBps: number;
}

export interface HyperliquidFundingExtremes {
  totalPerps: number;
  positiveCount: number;
  negativeCount: number;
  averageAnnualisedPct: number;
  highestPositive: HyperliquidPerpSnapshot[];
  mostNegative: HyperliquidPerpSnapshot[];
  highestVolume: HyperliquidPerpSnapshot[];
}

function round(value: number, decimals = 4): number {
  const factor = 10 ** decimals;
  return Math.round(value * factor) / factor;
}

/** Computes top-of-book depth and volume/notional imbalance from a normalised L2 order book. */
export function computeOrderBookImbalance(book: NormalizedOrderBook, levels = 10): OrderBookImbalance {
  if (!Number.isInteger(levels) || levels < 1 || levels > 100) {
    throw new Error(`levels must be an integer between 1 and 100 (got ${levels})`);
  }
  const bids = book.bids.slice(0, levels);
  const asks = book.asks.slice(0, levels);
  const topBid = bids[0];
  const topAsk = asks[0];
  if (!topBid || !topAsk || topBid.price <= 0 || topAsk.price <= 0) {
    throw new Error(`Order book for ${book.exchange} ${book.market} must contain at least one positive bid and ask`);
  }

  let bidVolume = 0;
  let bidNotionalUsd = 0;
  for (const level of bids) {
    bidVolume += level.size;
    bidNotionalUsd += level.price * level.size;
  }

  let askVolume = 0;
  let askNotionalUsd = 0;
  for (const level of asks) {
    askVolume += level.size;
    askNotionalUsd += level.price * level.size;
  }

  const midPrice = (topBid.price + topAsk.price) / 2;
  const spreadBps = ((topAsk.price - topBid.price) / midPrice) * 10_000;
  const totalVol = bidVolume + askVolume;
  const totalNotional = bidNotionalUsd + askNotionalUsd;
  const volumeImbalance = totalVol > 0 ? (bidVolume - askVolume) / totalVol : 0;
  const notionalImbalance = totalNotional > 0 ? (bidNotionalUsd - askNotionalUsd) / totalNotional : 0;
  const pressure: BookPressure =
    notionalImbalance >= 0.15 ? "bid-heavy" : notionalImbalance <= -0.15 ? "ask-heavy" : "balanced";

  return {
    exchange: book.exchange,
    market: book.market,
    symbol: book.symbol,
    levelsAnalysed: Math.min(Math.max(bids.length, asks.length), levels),
    bestBid: topBid.price,
    bestAsk: topAsk.price,
    midPrice: round(midPrice, 6),
    spreadBps: round(spreadBps, 2),
    bidVolume: round(bidVolume, 6),
    askVolume: round(askVolume, 6),
    bidNotionalUsd: round(bidNotionalUsd, 2),
    askNotionalUsd: round(askNotionalUsd, 2),
    volumeImbalance: round(volumeImbalance, 4),
    notionalImbalance: round(notionalImbalance, 4),
    pressure,
  };
}

/** Summarises cross-exchange price dispersion, best bid/ask venues and own-book spreads. */
export function summariseCrossExchangeSpread(tickers: readonly ExchangeTicker[]): CrossExchangeSpreadSummary {
  const valid = tickers.filter((t) => t.bestBid > 0 && t.bestAsk > 0 && t.midPrice > 0);
  if (valid.length === 0) {
    throw new Error("At least one valid ExchangeTicker is required to summarise cross-exchange spread");
  }

  let bestBid = valid[0]!;
  let bestAsk = valid[0]!;
  let lowestMid = valid[0]!;
  let highestMid = valid[0]!;
  let tightest = valid[0]!;
  let widest = valid[0]!;

  for (const ticker of valid) {
    if (ticker.bestBid > bestBid.bestBid) bestBid = ticker;
    if (ticker.bestAsk < bestAsk.bestAsk) bestAsk = ticker;
    if (ticker.midPrice < lowestMid.midPrice) lowestMid = ticker;
    if (ticker.midPrice > highestMid.midPrice) highestMid = ticker;
    if (ticker.spreadBps < tightest.spreadBps) tightest = ticker;
    if (ticker.spreadBps > widest.spreadBps) widest = ticker;
  }

  const sortedMids = valid.map((t) => t.midPrice).sort((a, b) => a - b);
  const middle = Math.floor(sortedMids.length / 2);
  const medianMid =
    sortedMids.length % 2 === 1
      ? sortedMids[middle]!
      : (sortedMids[middle - 1]! + sortedMids[middle]!) / 2;

  const midDispersionBps = ((highestMid.midPrice - lowestMid.midPrice) / medianMid) * 10_000;
  const crossVenueSpreadBps = ((bestBid.bestBid - bestAsk.bestAsk) / medianMid) * 10_000;

  return {
    venueCount: valid.length,
    bestBidVenue: bestBid.exchange,
    bestBid: bestBid.bestBid,
    bestAskVenue: bestAsk.exchange,
    bestAsk: bestAsk.bestAsk,
    lowestMidVenue: lowestMid.exchange,
    lowestMid: lowestMid.midPrice,
    highestMidVenue: highestMid.exchange,
    highestMid: highestMid.midPrice,
    medianMid: round(medianMid, 6),
    midDispersionBps: round(midDispersionBps, 2),
    crossVenueSpreadBps: round(crossVenueSpreadBps, 2),
    crossed: bestBid.bestBid > bestAsk.bestAsk,
    tightestVenue: tightest.exchange,
    tightestSpreadBps: round(tightest.spreadBps, 2),
    widestVenue: widest.exchange,
    widestSpreadBps: round(widest.spreadBps, 2),
  };
}

/** Summarises a series of OHLCV candles into return, range, VWAP and realised volatility. */
export function summariseCandles(candles: readonly Candle[]): CandleSummary {
  if (candles.length === 0) {
    throw new Error("At least one candle is required to compute a summary");
  }

  const ordered = [...candles].sort((a, b) => a.timestamp - b.timestamp);
  const first = ordered[0]!;
  const last = ordered[ordered.length - 1]!;

  let high = -Infinity;
  let low = Infinity;
  let totalVolume = 0;
  let vwapNumerator = 0;
  let rangeBpsSum = 0;

  for (const c of ordered) {
    if (c.high > high) high = c.high;
    if (c.low < low) low = c.low;
    const typical = (c.high + c.low + c.close) / 3;
    totalVolume += c.volume;
    vwapNumerator += typical * c.volume;
    rangeBpsSum += c.open > 0 ? ((c.high - c.low) / c.open) * 10_000 : 0;
  }

  const logReturns: number[] = [];
  for (let i = 1; i < ordered.length; i++) {
    const prev = ordered[i - 1]!.close;
    const curr = ordered[i]!.close;
    if (prev > 0 && curr > 0) logReturns.push(Math.log(curr / prev));
  }

  let realisedVolatilityBps = 0;
  if (logReturns.length >= 2) {
    const mean = logReturns.reduce((acc, r) => acc + r, 0) / logReturns.length;
    const variance = logReturns.reduce((acc, r) => acc + (r - mean) ** 2, 0) / (logReturns.length - 1);
    realisedVolatilityBps = Math.sqrt(variance) * 10_000;
  }

  const change = last.close - first.open;
  const changePct = first.open > 0 ? (change / first.open) * 100 : 0;
  const vwap = totalVolume > 0 ? vwapNumerator / totalVolume : last.close;

  return {
    exchange: first.exchange,
    symbol: first.symbol,
    interval: first.interval,
    count: ordered.length,
    fromIso: first.isoTime,
    toIso: last.isoTime,
    open: first.open,
    close: last.close,
    high,
    low,
    change: round(change, 6),
    changePct: round(changePct, 4),
    totalVolume: round(totalVolume, 6),
    vwap: round(vwap, 6),
    averageRangeBps: round(rangeBpsSum / ordered.length, 2),
    realisedVolatilityBps: round(realisedVolatilityBps, 2),
  };
}

/** Ranks Hyperliquid perpetual markets by positive funding, negative funding and 24h notional volume. */
export function rankHyperliquidFundingExtremes(
  perps: readonly HyperliquidPerpSnapshot[],
  topN = 5,
): HyperliquidFundingExtremes {
  if (!Number.isInteger(topN) || topN < 1 || topN > 50) {
    throw new Error(`topN must be an integer between 1 and 50 (got ${topN})`);
  }
  if (perps.length === 0) {
    throw new Error("At least one HyperliquidPerpSnapshot is required");
  }

  let positiveCount = 0;
  let negativeCount = 0;
  let aprSum = 0;
  for (const p of perps) {
    if (p.fundingRate1h > 0) positiveCount++;
    else if (p.fundingRate1h < 0) negativeCount++;
    aprSum += p.fundingRateAnnualisedPct;
  }

  const highestPositive = [...perps]
    .filter((p) => p.fundingRate1h > 0)
    .sort((a, b) => b.fundingRate1h - a.fundingRate1h)
    .slice(0, topN);

  const mostNegative = [...perps]
    .filter((p) => p.fundingRate1h < 0)
    .sort((a, b) => a.fundingRate1h - b.fundingRate1h)
    .slice(0, topN);

  const highestVolume = [...perps]
    .sort((a, b) => b.dayNotionalVolumeUsd - a.dayNotionalVolumeUsd)
    .slice(0, topN);

  return {
    totalPerps: perps.length,
    positiveCount,
    negativeCount,
    averageAnnualisedPct: round(aprSum / perps.length, 4),
    highestPositive,
    mostNegative,
    highestVolume,
  };
}
