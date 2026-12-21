# Contributing

Thanks for helping improve `crypto-openai-agent-tools`.

## Setup

```bash
npm install
npm run typecheck
npm run build
npm run smoke   # live mainnet public data, no keys needed
```

## Guidelines

- Keep it simple, idiomatic TypeScript with `strict: true`.
- All exchange access goes through the Siebly SDKs (`@siebly/hyperliquid-api`, `binance`, `bybit-api`, `okx-api`, `bitget-api`, `kucoin-api`, `gateio-api`, `coinbase-api`, `@siebly/kraken-api`, `@siebly/htx-api`). Do not add hardcoded exchange URLs or raw HTTP calls; the SDKs handle base URLs and transport.
- Reuse the SDKs' exported request and response types rather than casting.
- Tool schemas must stay strict: optional inputs are nullable and defaults apply in code.
- New exchanges or tools need a matching `npm run smoke` check.
- Update [CHANGELOG.md](./CHANGELOG.md) in the same pull request.

SDK docs: [docs.siebly.com](https://docs.siebly.com/).
