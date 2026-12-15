# Japan Visa MCP

> I applied for permanent residence in Tokyo in February. Has the estimate changed since last month?

If I told you in August that you could expect to hear back in November, then told you the same thing in September, your estimated wait would be a month shorter. The forecast wouldn’t have moved at all.

That distinction is where I’m starting with Japan Visa MCP.

I built [Japan Visa Predictions](https://www.jpvisapredict.com/) to estimate processing times from Japan’s published immigration statistics. This project will let you query those estimates from an assistant that supports the [Model Context Protocol](https://modelcontextprotocol.io/).

## The first question

For a given immigration bureau, application type and submission month, the server will compare estimates from two successive monthly releases. It will show which figures changed, how far the estimated completion date moved and when there isn’t enough information to make a fair comparison.

The estimates describe groups of applications. The server has no access to individual case records.

## Development

The comparison contract and test fixtures run locally on Node.js 24 (24.12.0 or later within 24.x). Use pnpm 10.34.10 for the TypeScript project. The fixtures are synthetic and exercise the comparisons without credentials. The MCP transport is still in development.

```sh
corepack enable pnpm
pnpm install --frozen-lockfile --ignore-scripts
pnpm test
```

In the meantime, you can [try the forecasting tool](https://www.jpvisapredict.com/) or [read how the estimates are calculated](https://www.jpvisapredict.com/methodology).
