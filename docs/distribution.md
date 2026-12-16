# Japan Visa MCP

Compare the estimated completion month for a group of Japan visa applicants across two monthly reports from [Japan Visa Predictions](https://www.jpvisapredict.com/). The local MCP server exposes one read-only tool, `compare_completion_month`. It cannot check an individual application or predict approval.

[Source for 0.1.2](https://github.com/JupitersLB/japan-visa-mcp/tree/v0.1.2) · [MCP Registry](https://registry.modelcontextprotocol.io/v0.1/servers/io.github.JupitersLB%2Fjapan-visa-mcp/versions/latest) · [Tool reference](https://github.com/JupitersLB/japan-visa-mcp#choose-a-group-and-reports)

## Connect your client

Use **Node.js 24 LTS** (24.24.0 or newer within 24.x) and **pnpm** (tested with 10.34.10). Add the following entry to a client that supports `mcpServers` and restart it.

```json
{
  "mcpServers": {
    "japan-visa": {
      "command": "pnpm",
      "args": ["dlx", "japan-visa-mcp@0.1.2"]
    }
  }
}
```

pnpm fetches the [published package](https://www.npmjs.com/package/japan-visa-mcp) on first use. The executable waits for MCP messages over stdio. **Demo mode uses labelled synthetic data** and requires no account or API key.

## Try a comparison

> For permanent residence applications submitted in Tokyo in February 2025, did the estimated completion month change between the August and September 2025 reports?

**Synthetic result** · Both reports estimate **November 2025**. The remaining wait drops from three months to two as time passes. If you ask for the July 2025 report instead, the demo returns `unavailable` because it has no earlier report for that comparison.

## Enable live data

Append `"--live"` to the `args` array and restart the server. Only enable this mode if you want accepted questions sent to `www.jpvisapredict.com`. The HTTPS query includes the bureau, category, submission month and basis, plus timing and report month when supplied. The service can log those details. Avoid identifying information. The server sends no credentials or chat transcript.

The default `auto` basis prefers compatible published estimates. If the archive is incomplete or model versions differ, the service can reconstruct both estimates and explain the fallback. Reconstructions can reflect later corrections. Use `published` to require two compatible archived estimates. Live failures never switch to synthetic results.

## Inspect or build the package

Check out [v0.1.2](https://github.com/JupitersLB/japan-visa-mcp/tree/v0.1.2) to build this version. The repository contains the example client and [build instructions](https://github.com/JupitersLB/japan-visa-mcp/blob/master/CONTRIBUTING.md). Run these commands from the repository root.

```sh
pnpm install --frozen-lockfile --ignore-scripts
pnpm run package
```

To test that build, replace `japan-visa-mcp@0.1.2` in the client configuration with the absolute path to `artifacts/japan-visa-mcp-0.1.2.tgz`.

[Security and privacy](https://github.com/JupitersLB/japan-visa-mcp/blob/master/SECURITY.md) · [MIT licence](https://github.com/JupitersLB/japan-visa-mcp/blob/master/LICENSE)

The licence covers this package. The upstream forecasting service and its data remain separate.
