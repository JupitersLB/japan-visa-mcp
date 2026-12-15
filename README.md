# Japan Visa MCP

> I applied for permanent residence in Tokyo in February. Has the estimate changed since last month?

Which year? For the **February 2025** group in the synthetic example, the August and September reports both estimate completion in **November 2025**. The remaining wait falls from three months to two. The completion month stays put.

This local [Model Context Protocol](https://modelcontextprotocol.io/) server compares two successive monthly reports for an applicant group. All the data here is **synthetic**. [Japan Visa Predictions](https://www.jpvisapredict.com/) is the upstream forecasting service. The demo sends one simulated `GET /predictions/compare` per valid question. It has no access to live forecasts or individual records. The [proposed API contract](docs/architecture.md#proposed-api-contract) is provisional.

## Try it

Use Node.js 24 (24.12.0 or later within 24.x) and pnpm 10.34.10. Node runs the TypeScript files directly. Corepack selects the version of pnpm pinned in `package.json`. The example client starts a server over standard input and output, discovers its tool, asks nine questions and closes the connection. No API key, account or model is needed.

```sh
git clone --branch setup-mcp https://github.com/JupitersLB/japan-visa-mcp.git
cd japan-visa-mcp
corepack enable pnpm
pnpm install --frozen-lockfile --ignore-scripts
pnpm test
pnpm run demo
```

To see the text and structured evidence for one question, run this from the checkout.

```sh
pnpm run demo '{"bureau":"Tokyo","category":"permanent-residence","submitted":"2025-02","timing":"mid","report":"2025-09"}'
```

For another stdio client, use `node` as the command and the absolute path to `src/server.ts` as its sole argument. Run `node src/server.ts` to start the server directly. It waits for MCP messages on stdin.

## What the tool compares

The single read-only tool, `compare_completion_month`, takes the group and optional timing, reporting cutoff and comparison basis. Use `YYYY-MM` for `submitted` and `report`. The earlier cutoff is the previous calendar month. Omit `submitted` if the year is unknown. The tool will ask for it.

The examples default to mid-month submission and the latest synthetic report (February 2026). The default `basis` is `auto`. It prefers a compatible published pair. When the simulated service reconstructs both estimates, the answer explains why. Use `published` or `reconstructed` to require that basis.

Try the same January comparison twice. The synthetic published estimates use different model versions. The first call withholds a change. The second returns two reconstructed estimates and explains the fallback.

```sh
pnpm run demo '{"bureau":"Tokyo","category":"permanent-residence","submitted":"2025-02","report":"2026-01","basis":"published"}'
pnpm run demo '{"bureau":"Tokyo","category":"permanent-residence","submitted":"2025-02","report":"2026-01","basis":"auto"}'
```

Try these combinations with the Tokyo permanent residence group above.

| Report | Timing | Result for February 2025 submissions |
| --- | --- | --- |
| 2025-08 | mid | October → November 2025, one month later |
| 2025-09 | mid | November 2025 in both reports, one month less to wait |
| 2025-10 | mid | November → October 2025, one month earlier |
| 2025-07 | mid | No June estimate to compare |
| 2025-09 | early | The estimation methods differ |
| 2025-09 | late | The September release is marked stale |

A positive `changeMonths` means later, a negative value means earlier and zero means unchanged. Each estimate includes its reporting month, median completion month, method, provenance, bureau activity for this category and an optional p20–p80 band. Reconstructed estimates can reflect later data corrections. They cannot establish what a past release showed. A change in activity alone cannot explain why an estimate moved.

When the evidence is incomplete or incompatible, the result gives a reason and omits the delta. Forecast accuracy is outside the scope of these examples. Read about the upstream [forecasting methodology](https://www.jpvisapredict.com/methodology).

## How it works

Follow [one request through the server](docs/architecture.md) or [compare the two designs and their measured costs](docs/benchmark.md). Run the local benchmark after `pnpm install --frozen-lockfile --ignore-scripts`.

```sh
pnpm run benchmark
```
