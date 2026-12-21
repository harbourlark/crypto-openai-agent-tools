# Security Policy

## Scope

`crypto-openai-agent-tools` exposes read-only market data tools that call public exchange endpoints through the typed [Siebly](https://siebly.com) SDKs, plus an optional order tool that is a dry run by default and only submits when you pass credentials and the model sets `dryRun: false`.

## Key and wallet guidance

1. **Strict IP whitelists**: always restrict every exchange API key to the IP addresses of the machine running your agent.
2. **Minimum permissions**: grant only what your agent needs (usually read plus spot trade). Never enable withdrawals or transfers on agent keys.
3. **Hyperliquid**: use a dedicated API wallet (agent wallet) approved from your main account rather than your main wallet private key, and revoke it when no longer needed. Guide: [docs.siebly.com/hyperliquid](https://docs.siebly.com/hyperliquid/).
4. Keep `maxNotionalUsd` low and keep `maxDistanceFromMidBps` tight.
5. Load secrets from environment variables or a secrets manager. Never place keys in prompts, tool inputs, logs or source control.

## Reporting a vulnerability

Please open a private GitHub Security Advisory on this repository. Non-sensitive issues can go to [GitHub Issues](https://github.com/harbourlark/crypto-openai-agent-tools/issues).
