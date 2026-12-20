import { fetchExchangeOrderBook } from "./orderbook.js";
import type { ExchangeId, ExchangeTicker, NormalizedOrderBook } from "./types.js";

/** Derives best bid, best ask, mid and spread from a normalised order book. */
export function bookToTicker(book: NormalizedOrderBook): ExchangeTicker {
  const bestBid = book.bids[0]?.price;
  const bestAsk = book.asks[0]?.price;
  if (bestBid === undefined || bestAsk === undefined) {
    throw new Error(`Empty order book for ${book.market} on ${book.exchange}`);
  }
  const midPrice = (bestBid + bestAsk) / 2;
  return {
    exchange: book.exchange,
    market: book.market,
    bestBid,
    bestAsk,
    midPrice,
    spreadBps: Math.round(((bestAsk - bestBid) / midPrice) * 10_000 * 100) / 100,
    latencyMs: book.latencyMs,
  };
}

/** Fetches a live top-of-book ticker for one exchange via its Siebly SDK. */
export async function fetchTicker(exchange: ExchangeId, symbol: string): Promise<ExchangeTicker> {
  return bookToTicker(await fetchExchangeOrderBook(exchange, symbol, 5));
}
