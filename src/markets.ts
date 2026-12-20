import { RestClient as HyperliquidClient } from '@siebly/hyperliquid-api';
import { MainClient as BinanceClient } from 'binance';
import { RestClientV5 as BybitClient } from 'bybit-api';
import { RestClient as OkxClient } from 'okx-api';
import { RestClientV2 as BitgetClient } from 'bitget-api';
import { SpotClient as KucoinSpotClient } from 'kucoin-api';
import { RestClient as GateClient } from 'gateio-api';
import { CBAdvancedTradeClient as CoinbaseClient } from 'coinbase-api';
import { SpotClient as KrakenSpotClient } from '@siebly/kraken-api';
import { SpotClient as HtxSpotClient } from '@siebly/htx-api';

import {
  ALL_EXCHANGES,
  type ExchangeError,
  type ExchangeId,
  type FetchMarketsOptions,
  type FetchMarketsResult,
  type MarketSpec,
} from './types.js';

function decimalsToStep(decimals: number | string | undefined): string {
  const n = typeof decimals === 'string' ? Number.parseInt(decimals, 10) : decimals;
  if (typeof n !== 'number' || !Number.isFinite(n) || n < 0) return '-';
  if (n === 0) return '1';
  return '0.' + '0'.repeat(Math.min(n - 1, 12)) + '1';
}

function normaliseKrakenAsset(raw: string): string {
  const upper = raw.toUpperCase();
  if (upper === 'XXBT' || upper === 'XBT') return 'BTC';
  if (upper === 'XETH') return 'ETH';
  if (upper === 'ZUSD') return 'USD';
  if (upper === 'ZEUR') return 'EUR';
  if (upper === 'ZGBP') return 'GBP';
  if (upper.length === 4 && (upper.startsWith('X') || upper.startsWith('Z'))) {
    return upper.slice(1);
  }
  return upper;
}

function withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`${label} timed out after ${ms}ms`)), ms);
    promise.then(
      (val) => {
        clearTimeout(timer);
        resolve(val);
      },
      (err) => {
        clearTimeout(timer);
        reject(err);
      },
    );
  });
}

async function fetchHyperliquid(): Promise<MarketSpec[]> {
  const client = new HyperliquidClient();
  const meta = await client.getPerpMetadata();
  return meta.universe.map((asset) => ({
    exchange: 'hyperliquid',
    marketType: 'perp',
    symbol: asset.name,
    base: asset.name.toUpperCase(),
    quote: 'USDC',
    status: asset.isDelisted ? 'delisted' : 'active',
    tickSize: 'sigfigs(5)',
    stepSize: decimalsToStep(asset.szDecimals),
    minSize: decimalsToStep(asset.szDecimals),
    maxLeverage: asset.maxLeverage,
  }));
}

async function fetchBinance(): Promise<MarketSpec[]> {
  const client = new BinanceClient();
  const info = await client.getExchangeInfo();
  return info.symbols.map((s) => {
    const priceFilter = s.filters.find((f) => f.filterType === 'PRICE_FILTER');
    const lotFilter = s.filters.find((f) => f.filterType === 'LOT_SIZE');
    const tickSize =
      priceFilter && 'tickSize' in priceFilter ? String(priceFilter.tickSize) : '-';
    const stepSize =
      lotFilter && 'stepSize' in lotFilter ? String(lotFilter.stepSize) : '-';
    const minSize =
      lotFilter && 'minQty' in lotFilter ? String(lotFilter.minQty) : '-';

    return {
      exchange: 'binance',
      marketType: 'spot',
      symbol: s.symbol,
      base: s.baseAsset.toUpperCase(),
      quote: s.quoteAsset.toUpperCase(),
      status: s.status.toLowerCase(),
      tickSize,
      stepSize,
      minSize,
    };
  });
}

async function fetchBybit(): Promise<MarketSpec[]> {
  const client = new BybitClient();
  const res = await client.getInstrumentsInfo({ category: 'spot' });
  return res.result.list.map((item) => ({
    exchange: 'bybit',
    marketType: 'spot',
    symbol: item.symbol,
    base: item.baseCoin.toUpperCase(),
    quote: item.quoteCoin.toUpperCase(),
    status: item.status.toLowerCase(),
    tickSize: item.priceFilter.tickSize,
    stepSize: item.lotSizeFilter.basePrecision,
    minSize: item.lotSizeFilter.minOrderQty,
  }));
}

async function fetchOkx(): Promise<MarketSpec[]> {
  const client = new OkxClient();
  const list = await client.getInstruments({ instType: 'SPOT' });
  return list.map((item) => ({
    exchange: 'okx',
    marketType: 'spot',
    symbol: item.instId,
    base: item.baseCcy.toUpperCase(),
    quote: item.quoteCcy.toUpperCase(),
    status: item.state.toLowerCase(),
    tickSize: item.tickSz,
    stepSize: item.lotSz,
    minSize: item.minSz,
  }));
}

async function fetchBitget(): Promise<MarketSpec[]> {
  const client = new BitgetClient();
  const res = await client.getSpotSymbolInfo();
  return res.data.map((item) => ({
    exchange: 'bitget',
    marketType: 'spot',
    symbol: item.symbol,
    base: item.baseCoin.toUpperCase(),
    quote: item.quoteCoin.toUpperCase(),
    status: item.status.toLowerCase(),
    tickSize: decimalsToStep(item.pricePrecision),
    stepSize: decimalsToStep(item.quantityPrecision),
    minSize: item.minTradeAmount,
  }));
}

async function fetchKucoin(): Promise<MarketSpec[]> {
  const client = new KucoinSpotClient();
  const res = await client.getSymbols();
  return res.data.map((item) => ({
    exchange: 'kucoin',
    marketType: 'spot',
    symbol: item.symbol,
    base: item.baseCurrency.toUpperCase(),
    quote: item.quoteCurrency.toUpperCase(),
    status: item.enableTrading ? 'active' : 'disabled',
    tickSize: item.priceIncrement,
    stepSize: item.baseIncrement,
    minSize: item.baseMinSize,
  }));
}

async function fetchGateio(): Promise<MarketSpec[]> {
  const client = new GateClient();
  const list = await client.getSpotCurrencyPairs();
  return list.map((item) => ({
    exchange: 'gateio',
    marketType: 'spot',
    symbol: item.id ?? '',
    base: (item.base ?? '').toUpperCase(),
    quote: (item.quote ?? '').toUpperCase(),
    status: item.trade_status ?? 'unknown',
    tickSize: decimalsToStep(item.precision),
    stepSize: decimalsToStep(item.amount_precision),
    minSize: item.min_base_amount ?? '-',
  }));
}

async function fetchCoinbase(): Promise<MarketSpec[]> {
  const client = new CoinbaseClient();
  const res = await client.getPublicProducts({ product_type: 'SPOT' });
  const products = res.products ?? [];
  return products.map((item) => ({
    exchange: 'coinbase',
    marketType: 'spot',
    symbol: item.product_id,
    base: item.base_currency_id.toUpperCase(),
    quote: item.quote_currency_id.toUpperCase(),
    status: item.trading_disabled ? 'disabled' : item.status.toLowerCase(),
    tickSize: item.quote_increment,
    stepSize: item.base_increment,
    minSize: item.base_min_size,
  }));
}

async function fetchKraken(): Promise<MarketSpec[]> {
  const client = new KrakenSpotClient();
  const res = await client.getAssetPairs();
  return Object.entries(res.result).map(([key, pair]) => {
    const wsParts = pair.wsname ? pair.wsname.split('/') : null;
    const base = wsParts ? normaliseKrakenAsset(wsParts[0]) : normaliseKrakenAsset(pair.base);
    const quote = wsParts ? normaliseKrakenAsset(wsParts[1]) : normaliseKrakenAsset(pair.quote);
    const maxLev =
      pair.leverage_buy && pair.leverage_buy.length > 0
        ? Math.max(...pair.leverage_buy)
        : undefined;

    return {
      exchange: 'kraken',
      marketType: 'spot',
      symbol: pair.wsname ?? pair.altname ?? key,
      base,
      quote,
      status: pair.status ?? 'online',
      tickSize: decimalsToStep(pair.pair_decimals),
      stepSize: decimalsToStep(pair.lot_decimals),
      minSize: pair.ordermin ?? '-',
      maxLeverage: maxLev,
    };
  });
}

async function fetchHtx(): Promise<MarketSpec[]> {
  const client = new HtxSpotClient();
  const res = await client.getTradingSymbols();
  return res.data.map((item) => ({
    exchange: 'htx',
    marketType: 'spot',
    symbol: item.sc,
    base: item.bc.toUpperCase(),
    quote: item.qc.toUpperCase(),
    status: item.state.toLowerCase(),
    tickSize: decimalsToStep(item.tpp),
    stepSize: decimalsToStep(item.tap),
    minSize: '-',
  }));
}

const FETCHERS: Record<ExchangeId, () => Promise<MarketSpec[]>> = {
  hyperliquid: fetchHyperliquid,
  binance: fetchBinance,
  bybit: fetchBybit,
  okx: fetchOkx,
  bitget: fetchBitget,
  kucoin: fetchKucoin,
  gateio: fetchGateio,
  coinbase: fetchCoinbase,
  kraken: fetchKraken,
  htx: fetchHtx,
};

export async function fetchMarkets(
  options: FetchMarketsOptions = {},
): Promise<FetchMarketsResult> {
  const exchanges = options.exchanges && options.exchanges.length > 0
    ? options.exchanges
    : [...ALL_EXCHANGES];
  const timeoutMs = options.timeoutMs ?? 12_000;

  const settled = await Promise.allSettled(
    exchanges.map((ex) => withTimeout(FETCHERS[ex](), timeoutMs, ex)),
  );

  const markets: MarketSpec[] = [];
  const errors: ExchangeError[] = [];

  settled.forEach((outcome, i) => {
    const ex = exchanges[i];
    if (outcome.status === 'fulfilled') {
      markets.push(...outcome.value);
    } else {
      const msg =
        outcome.reason instanceof Error
          ? outcome.reason.message
          : String(outcome.reason);
      errors.push({ exchange: ex, message: msg });
    }
  });

  return {
    markets,
    errors,
    fetchedAt: new Date().toISOString(),
  };
}

const PREFERRED_QUOTES = ['USDC', 'USDT', 'USD'];

export async function inspectBase(
  baseAsset: string,
  options: FetchMarketsOptions & { quote?: string } = {},
): Promise<FetchMarketsResult> {
  const targetBase = baseAsset.trim().toUpperCase();
  const targetQuote = options.quote?.trim().toUpperCase();
  const result = await fetchMarkets(options);

  const matched = result.markets.filter((m) => {
    if (m.base !== targetBase) return false;
    if (targetQuote) return m.quote === targetQuote;
    return PREFERRED_QUOTES.includes(m.quote);
  });

  // Pick one primary row per exchange when no explicit quote is set
  const selected: MarketSpec[] = [];
  if (targetQuote) {
    selected.push(...matched);
  } else {
    const byExchange = new Map<ExchangeId, MarketSpec[]>();
    for (const m of matched) {
      const arr = byExchange.get(m.exchange) ?? [];
      arr.push(m);
      byExchange.set(m.exchange, arr);
    }
    for (const ex of options.exchanges ?? ALL_EXCHANGES) {
      const rows = byExchange.get(ex);
      if (!rows || rows.length === 0) continue;
      rows.sort(
        (a, b) => PREFERRED_QUOTES.indexOf(a.quote) - PREFERRED_QUOTES.indexOf(b.quote),
      );
      selected.push(rows[0]);
    }
  }

  return {
    markets: selected,
    errors: result.errors,
    fetchedAt: result.fetchedAt,
  };
}

export async function searchMarkets(
  query: string,
  options: FetchMarketsOptions & { limit?: number } = {},
): Promise<FetchMarketsResult> {
  const q = query.trim().toUpperCase();
  const result = await fetchMarkets(options);
  const filtered = result.markets.filter(
    (m) =>
      m.symbol.toUpperCase().includes(q) ||
      m.base.includes(q) ||
      m.quote.includes(q),
  );
  const limit = options.limit ?? 50;
  return {
    markets: filtered.slice(0, limit),
    errors: result.errors,
    fetchedAt: result.fetchedAt,
  };
}
