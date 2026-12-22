# Changelog

## 0.2.0 - 2026-12-22

### Added
- Zero-network `crypto-openai-agent-tools/analytics` subpath export with pure typed analytics helpers: `computeOrderBookImbalance`, `summariseCrossExchangeSpread`, `summariseCandles` and `rankHyperliquidFundingExtremes`.
- 4 new `@openai/agents` function tools (10 tools total by default): `analyse_crypto_orderbook_imbalance`, `analyse_cross_exchange_spread`, `analyse_hyperliquid_funding_extremes` and `analyse_crypto_candles`.
- `includeAnalyticsTools` option (default `true`) on `createCryptoAgentTools` and `createCryptoMarketAgent`.
- Deterministic `node:test` unit test suite (`test/analytics.test.mjs`) wired into `npm test`, `prepublishOnly` and Node 20/22 CI.
- Live analytics tool checks in `npm run smoke`.

## 0.1.1 - 2026-12-21

### Added
- Lazy per-exchange Siebly REST client cache shared by all tools, with `getPublicClient()` and `clearClientCache()`.
- `MarketToolOptions` (`exchanges` default subset, `timeoutMs`) on `createTickerTool`, `createMarketsTool`, `createCryptoAgentTools` and `createCryptoMarketAgent`.
- Validation helpers `resolveExchanges`, `assertSymbol` and `isExchangeId`.
- Rejection checks in `npm run smoke` (blank symbol, unknown exchange, out-of-range limit, notional cap, distance from mid, exchange deduplication, cache reset).
- README architecture diagram, full API and options reference, 10-exchange Siebly SDK matrix, security and troubleshooting sections.
- `SECURITY.md`, `CONTRIBUTING.md` and this changelog.

### Changed
- Blank symbols, unknown or duplicate exchanges and out-of-range numbers now fail with clear errors before any request is made.
- `package.json`: `exports` map, `author`, `prepublishOnly`, explicit `files` list (examples excluded) and broader keywords.

### Fixed
- Missing credentials error now points to `createCryptoAgentTools({ credentials })`.

## 0.1.0 - 2026-12-20

- Initial release: 6 `@openai/agents` tools for live data across 10 exchanges via Siebly SDKs.
