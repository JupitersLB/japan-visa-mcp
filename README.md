# Japan Visa MCP

> I applied for permanent residence in Tokyo in February. Has the estimate changed since last month?

If I told you in August that you could expect to hear back in November, then told you the same thing in September, your estimated wait would be a month shorter. The forecast wouldn’t have moved at all.

That distinction is where I’m starting with Japan Visa MCP.

I built [Japan Visa Predictions](https://www.jpvisapredict.com/) to estimate processing times from Japan’s published immigration statistics. This project will let you query those estimates from an assistant that supports the [Model Context Protocol](https://modelcontextprotocol.io/).

## The first question

For a given immigration bureau, application type and submission month, the server will compare estimates from two successive monthly releases. It will show which figures changed, how far the estimated completion date moved and when there isn’t enough information to make a fair comparison.

The estimates describe groups of applications. The server has no access to individual case records.

## Development

This repository starts with the design. I’ll publish the implementation, architecture diagrams and reproducible benchmarks here as I go. There’s no package to install yet.

In the meantime, you can [try the forecasting tool](https://www.jpvisapredict.com/) or [read how the estimates are calculated](https://www.jpvisapredict.com/methodology).
