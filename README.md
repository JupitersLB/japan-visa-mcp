# Japan Visa MCP

> I applied for permanent residence in Tokyo in February. Has my estimated completion month changed since the previous report?

Which year? For the **February 2025** group in the offline example, the August and September reports both estimate **November 2025**. The remaining wait falls from three months to two. The expected completion month stays put.

This [Model Context Protocol](https://modelcontextprotocol.io/) server offers a single read-only tool, `compare_completion_month`. It can fetch live group estimates from [Japan Visa Predictions](https://www.jpvisapredict.com/) or run offline with synthetic examples. No account, API key or model call is required.

## Try it

Use Node.js 24 (24.12.0 or later within 24.x) and pnpm 10.34.10. Node runs the TypeScript files directly. Corepack selects the version of pnpm pinned in `package.json`.

```sh
git clone --branch setup-mcp https://github.com/JupitersLB/japan-visa-mcp.git
cd japan-visa-mcp
corepack enable pnpm
pnpm install --frozen-lockfile --ignore-scripts
pnpm run typecheck
pnpm test
pnpm run demo
```

### Ask a live question

```sh
pnpm run live '{"bureau":"Tokyo","category":"permanent-residence","submitted":"2026-02"}'
```

The example client starts a live server over stdio, discovers the tool, prints a short explanation and the structured evidence, then disconnects. Omit `report` to use the latest eligible reporting month. Specify an earlier month and an explicit basis to ask a historical question.

```sh
pnpm run live '{"bureau":"Tokyo","category":"permanent-residence","submitted":"2025-02","report":"2026-09","basis":"published"}'
```

Live mode sends one HTTPS GET per valid question to `www.jpvisapredict.com/api/predictions/compare`. The service sees the selected group, dates and basis. Keep names, application numbers and other personal details out of requests. Live results depend on the available data. A failed request never falls back to examples.

### Connect an MCP client

For clients using an `mcpServers` configuration, replace the path with the absolute location of the checkout.

```json
{
  "mcpServers": {
    "japan-visa": {
      "command": "node",
      "args": ["/absolute/path/to/japan-visa-mcp/src/server.ts", "--live"]
    }
  }
}
```

Use `node src/server.ts --live` to start the live stdio server directly. Remove `--live` for synthetic examples. The server waits for MCP messages on standard input. Use the example client for a terminal question.

## What the tool compares

Each question compares a single group across two consecutive reporting months. Ask for the year if it is missing. The tool can also return a clarification before contacting the service.

| Input | Meaning |
| --- | --- |
| `bureau` | A reporting office such as `Tokyo` or `Osaka`. See the [full list](docs/architecture.md#supported-groups). |
| `category` | An application category such as `permanent-residence`, `extension` or `status-change`. |
| `submitted` | Submission month in `YYYY-MM`. Omit it if the year is unclear. |
| `timing` | `early`, `mid` (default) or `late`. |
| `report` | Later reporting month in `YYYY-MM`. Defaults to the latest eligible report. |
| `basis` | `auto` (default), `published` or `reconstructed`. |

`auto` prefers two compatible published snapshots. If history is missing or model versions differ, the service can reconstruct **both** estimates from one data revision. The response explains the fallback. Reconstruction may reflect later corrections and cannot establish what was originally published. Use `published` to require an archived pair.

A positive `changeMonths` means later, a negative value means earlier and zero means unchanged. The tool reports each remaining wait separately, along with observed activity, median completion, available P20–P80 ranges and model provenance. It withholds movement for a cleared queue or insufficient evidence. Group statistics cannot establish a cause, a personal decision date or an approval probability. See the [forecasting methodology](https://www.jpvisapredict.com/methodology).

## Reproduce the offline example

```sh
pnpm run demo '{"bureau":"Tokyo","category":"permanent-residence","submitted":"2025-02","timing":"mid","report":"2025-09"}'
```

The offline demo uses synthetic Tokyo permanent residence data. These examples use mid-month timing and `auto` unless specified.

| Submitted | Report | Expected result |
| --- | --- | --- |
| 2025-02 | 2025-08 | October → November 2025, one month later |
| 2025-02 | 2025-09 | November 2025 in both reports, one month less to wait |
| 2025-05 | 2025-10 | December → November 2025, one month earlier |
| 2025-02 | 2025-07 | No previous report |
| 2025-02 | 2026-01 | Model versions differ, so both estimates are reconstructed |
| 2025-02 | 2026-01 with `published` | No compatible published pair |

Follow [a request through the server](docs/architecture.md) or [compare designs and measured costs](docs/benchmark.md). Run `pnpm run benchmark` to reproduce the offline measurements.
