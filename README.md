# Japan Visa MCP

**Did the estimated completion month change, or did another month just pass?**

This [Model Context Protocol](https://modelcontextprotocol.io/) server compares one applicant group across two consecutive reports from [Japan Visa Predictions](https://www.jpvisapredict.com/). It provides one read-only tool, `compare_completion_month`. The default mode uses labelled synthetic examples. Live access is opt-in.

## Try it

Clone the repository. The default branch, `master`, tracks milestones.

```sh
git clone https://github.com/JupitersLB/japan-visa-mcp.git
cd japan-visa-mcp
```

**Development preview** — If your checkout contains only the project introduction, run `git switch setup-mcp` before continuing. You can also use that branch to try changes between milestones.

Use Node.js 24 LTS (24.24.0 or later in the 24.x line) and pnpm 10.34.10. With nvm, run `nvm install` here to select the version in [.nvmrc](.nvmrc). Node runs the TypeScript files directly. Corepack selects the pnpm version pinned in `package.json`.

After installation the tests, benchmark and demo run offline. They need no account, API key or model.

```sh
corepack enable pnpm
pnpm install --frozen-lockfile --ignore-scripts
pnpm run typecheck
pnpm test
pnpm run demo
```

The example client starts the server, discovers the tool over stdio and asks nine questions. To see the structured evidence for one question, pass a JSON object.

```sh
pnpm run demo '{"bureau":"Tokyo","category":"permanent-residence","submitted":"2025-02","report":"2025-09"}'
```

> **Synthetic answer.** The Tokyo permanent residence group submitted in February 2025. Both the August and September reports estimate completion in **November 2025**. The remaining wait fell from three months to two. The completion estimate stayed the same.

Try changing the dates. These synthetic examples use mid-month timing and `auto` unless specified.

| Submitted | Report | Expected result |
| --- | --- | --- |
| 2025-02 | 2025-08 | October → November 2025, one month later |
| 2025-02 | 2025-09 | November 2025 in both reports, one month less to wait |
| 2025-05 | 2025-10 | December → November 2025, one month earlier |
| 2025-02 | 2025-07 | Previous report missing |
| 2025-02 | 2026-01 | Published model versions differ, so both estimates are reconstructed |
| 2025-02 | 2026-01 with `published` | No compatible published pair |

## Ask a live question

```sh
pnpm run live '{"bureau":"Tokyo","category":"permanent-residence","submitted":"2026-02"}'
```

An accepted live question sends one credential-free HTTPS GET to `www.jpvisapredict.com/api/predictions/compare`. The URL contains the bureau, category, submission month and basis, plus timing and report month if you specify them. The service can log those details. A rare combination may help someone recognise an applicant from information shared elsewhere. The server sends no chat transcript. **Keep names, application numbers and other personal details out of requests.** A failed request never switches to the demo.

Each live server process permits two concurrent requests and 12 starts per rolling minute. If `busy` or `rate_limited` is returned, wait before trying again. See [security and privacy](SECURITY.md) for how to report a concern privately.

To ask what was actually published, require archived snapshots for both months.

```sh
pnpm run live '{"bureau":"Tokyo","category":"permanent-residence","submitted":"2025-10","basis":"published"}'
```

**Verification status.** The live client has been checked against reconstructed estimates and missing publication history. Successful comparisons of two published snapshots have been tested with synthetic data. Verification with two consecutive eligible live releases is pending.

## Connect an MCP client

For clients using an `mcpServers` configuration, substitute the absolute path to your checkout. This configuration runs offline.

```json
{
  "mcpServers": {
    "japan-visa": {
      "command": "node",
      "args": ["/absolute/path/to/japan-visa-mcp/src/server.ts"]
    }
  }
}
```

Append `"--live"` to the `args` array to enable live access. Check the Node.js version your MCP client uses. If its PATH differs from your terminal, replace `node` with the absolute path printed by `node -p "process.execPath"` under the supported runtime. The server waits for MCP messages on standard input. Use `pnpm run demo` or `pnpm run live` for terminal questions.

## Choose a group and reports

| Input | Meaning |
| --- | --- |
| `bureau` | Required reporting office, such as `Tokyo` or `Osaka`. See [supported groups](docs/architecture.md#supported-groups). |
| `category` | Required application category, such as `permanent-residence`, `extension` or `status-change`. |
| `submitted` | Submission month in `YYYY-MM`. Omit it if the year is unclear and the tool will ask. |
| `timing` | `early`, `mid` (default) or `late`. |
| `report` | Later reporting month in `YYYY-MM`. Defaults to the latest eligible report. |
| `basis` | `auto` (default), `published` or `reconstructed`. |

`auto` prefers compatible published snapshots. When an archive is missing or model versions differ, the service can reconstruct **both** estimates from a single data revision. The result gives the fallback reason. A reconstruction can reflect later corrections and cannot establish what was originally published. The tool never mixes bases.

## Read the result

The client prints a short explanation and, for a single question, structured evidence. Malformed or oversized arguments can be rejected by the SDK before the tool runs. Check `outcome.status` first.

| Status | Interpretation |
| --- | --- |
| `compared` | `changeMonths` is positive for later, negative for earlier and zero for unchanged. Check each report’s remaining wait separately. |
| `unavailable` | `reason` explains why movement was withheld. Missing history, a cleared queue and a failed request have distinct reasons. |
| `clarification` | Ask for the submission year and month before trying again. |

Each estimate includes its source and method, with observed activity and P20–P80 ranges where available. Group statistics cannot establish a cause, a personal decision date or an approval probability. See the [forecasting methodology](https://www.jpvisapredict.com/methodology).

[Follow a request](docs/architecture.md) · [Reproduce the benchmark](docs/benchmark.md) · [Changelog](CHANGELOG.md) · [Contribute](CONTRIBUTING.md)

## Licence

The code and documentation in this repository use the [MIT licence](LICENSE). Japan Visa Predictions runs the forecasting engine separately. This licence does not cover the private service, its source code or its data.
