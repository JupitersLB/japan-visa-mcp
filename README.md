# Japan Visa MCP

[![npm version](https://img.shields.io/npm/v/japan-visa-mcp)](https://www.npmjs.com/package/japan-visa-mcp)

Compare two consecutive [Japan Visa Predictions](https://www.jpvisapredict.com/) reports to see whether the estimated completion month changed for a group of applicants.

The local [Model Context Protocol](https://modelcontextprotocol.io/) server provides one read-only tool, `compare_completion_month`. It cannot look up an individual application or predict approval.

[MCP Registry](https://registry.modelcontextprotocol.io/v0.1/servers/io.github.JupitersLB%2Fjapan-visa-mcp/versions/latest) · [Live data and privacy](#ask-a-live-question) · [Tool reference](#choose-a-group-and-reports) · [Release notes](CHANGELOG.md)

## Connect an MCP client

Use **Node.js 24.24.0 or later in the 24.x line** and **pnpm** (tested with 10.34.10). Add this entry to a client that supports `mcpServers`, then restart it.

```json
{
  "mcpServers": {
    "japan-visa": {
      "command": "pnpm",
      "args": ["dlx", "japan-visa-mcp@0.1.1"]
    }
  }
}
```

**Demo mode is the default.** After pnpm fetches the package, the server uses labelled synthetic reports locally over stdio. No API key is needed. No questions go to Japan Visa Predictions.

If your client cannot find pnpm, set `command` to the absolute path to pnpm. For a terminal demo, [run the example client](#try-it).

## Example comparison

> For permanent residence applications submitted in Tokyo in February 2025, did the estimated completion month change between the August and September 2025 reports?

**Synthetic result** · The estimate stayed at **November 2025**. The remaining wait fell by one month.

| Report | Estimated completion | Remaining wait |
| --- | --- | ---: |
| August 2025 | November 2025 | 3 months |
| September 2025 | November 2025 | 2 months |

Try changing the later report to **August 2025**. The estimate moves from October to November, while the wait stays at three months. Choose **July 2025** and the demo returns `unavailable` because the June report is missing.

## Ask a live question

Replace the `args` array with the following and restart the server to enable live reports.

```json
["dlx", "japan-visa-mcp@0.1.1", "--live"]
```

Each accepted live question sends one HTTPS GET to `www.jpvisapredict.com/api/predictions/compare`. The URL contains the bureau, category, submission month and basis, plus any explicit timing and report month. The server sends no credentials or chat transcript.

**Keep personal details out of requests.** The service may log the URL. Even group details could identify someone when combined with information shared elsewhere. Live failures never switch to demo data. See [privacy and request limits](SECURITY.md).

## Choose a group and reports

The tool compares the requested report with the preceding month. The example above uses these arguments.

```json
{
  "bureau": "Tokyo",
  "category": "permanent-residence",
  "submitted": "2025-02",
  "report": "2025-09"
}
```

| Input | Meaning |
| --- | --- |
| `bureau` | Required reporting office, such as `Tokyo` or `Osaka`. See [supported groups](docs/architecture.md#supported-groups). |
| `category` | Required application category, such as `permanent-residence`, `extension` or `status-change`. |
| `submitted` | Submission month in `YYYY-MM`. If the year is unclear, omit it and the tool will ask. |
| `timing` | `early`, `mid` (default) or `late` in the submission month. |
| `report` | Later report in `YYYY-MM`. Defaults to the latest eligible report. |
| `basis` | `auto` (default), `published` or `reconstructed`. |

### Which estimates are compared?

- **`published`** answers what the service reported at the time. Both archived estimates must exist and be compatible.
- **`reconstructed`** recalculates both cutoffs from one data revision. Later corrections can change the result.
- **`auto`** prefers compatible published estimates. When history is missing or model versions differ, the service can reconstruct both estimates and explain why.

The tool never mixes the two bases. We have tested compatible published pairs with synthetic reports. [Live verification of that case is pending](docs/releases/0.1.0.md#verification-and-limits).

## Read the result

Each answer includes a short explanation and structured evidence. Check `outcome.status` first.

| Status | What to look for |
| --- | --- |
| `compared` | `changeMonths` is positive for later, negative for earlier and zero for unchanged. Check the remaining wait at each cutoff separately. |
| `unavailable` | `reason` explains why the tool withheld a comparison. Missing history, a cleared queue and a failed request have distinct reasons. |
| `clarification` | Supply the missing submission year and month. |

Estimates include the source and method, with observed activity and P20–P80 ranges where available. The data cannot establish why a forecast moved. See the [forecasting methodology](https://www.jpvisapredict.com/methodology).

## Try it

Run the example client without an assistant using the [supported Node.js version](.nvmrc) and Corepack.

```sh
git clone https://github.com/JupitersLB/japan-visa-mcp.git
cd japan-visa-mcp
corepack enable pnpm
pnpm install --frozen-lockfile --ignore-scripts
pnpm run demo
```

The client discovers the tool and asks nine synthetic questions. To print the explanation and structured evidence for one comparison, run this command.

```sh
pnpm run demo '{"bureau":"Tokyo","category":"permanent-residence","submitted":"2025-02","report":"2025-09"}'
```

This [live request](#ask-a-live-question) requires two archived estimates.

```sh
pnpm run live '{"bureau":"Tokyo","category":"permanent-residence","submitted":"2025-10","basis":"published"}'
```

[Architecture](docs/architecture.md) · [Benchmark](docs/benchmark.md) · [Package guide](docs/distribution.md) · [Contributing](CONTRIBUTING.md) · [Changelog](CHANGELOG.md)

## Licence

The [MIT licence](LICENSE) covers this repository’s code and documentation. Japan Visa Predictions operates the forecasting service separately. The licence excludes the forecasting engine, the service and its data.
