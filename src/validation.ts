import { ALL_EXCHANGES, type ExchangeId } from "./types.js";

const EXCHANGE_SET: ReadonlySet<string> = new Set(ALL_EXCHANGES);

export function isExchangeId(value: string): value is ExchangeId {
  return EXCHANGE_SET.has(value);
}

/** Rejects blank symbols with a helpful message and returns the trimmed value. */
export function assertSymbol(symbol: string, label = "symbol"): string {
  const trimmed = typeof symbol === "string" ? symbol.trim() : "";
  if (!trimmed) throw new Error(`${label} must be a non-blank asset, for example BTC or ETH.`);
  if (!/^[A-Za-z0-9._:/-]{1,40}$/.test(trimmed)) {
    throw new Error(`${label} "${trimmed}" contains unsupported characters.`);
  }
  return trimmed;
}

/** Validates and de-duplicates an exchange list, keeping the caller's order. Empty or missing means undefined. */
export function resolveExchanges(exchanges: readonly string[] | null | undefined): ExchangeId[] | undefined {
  if (!exchanges || exchanges.length === 0) return undefined;
  const out: ExchangeId[] = [];
  for (const raw of exchanges) {
    const id = raw.trim().toLowerCase();
    if (!isExchangeId(id)) {
      throw new Error(`Unknown exchange "${raw}". Supported: ${ALL_EXCHANGES.join(", ")}.`);
    }
    if (!out.includes(id)) out.push(id);
  }
  return out;
}

/** Ensures a finite number within [min, max]. */
export function assertRange(value: number, min: number, max: number, label: string): number {
  if (!Number.isFinite(value) || value < min || value > max) {
    throw new Error(`${label} must be a number between ${min} and ${max}, got ${value}.`);
  }
  return value;
}

export function assertPositive(value: number, label: string): number {
  if (!Number.isFinite(value) || value <= 0) throw new Error(`${label} must be a positive finite number, got ${value}.`);
  return value;
}

export function withTimeout<T>(promise: Promise<T>, ms: number | undefined, label: string): Promise<T> {
  if (!ms) return promise;
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`${label} timed out after ${ms}ms`)), ms);
    promise.then(
      (v) => { clearTimeout(timer); resolve(v); },
      (e: unknown) => { clearTimeout(timer); reject(e); },
    );
  });
}
