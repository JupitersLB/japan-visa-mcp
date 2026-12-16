# Japan Visa MCP

A local, read-only MCP server for comparing estimated completion months between two reports from [Japan Visa Predictions](https://www.jpvisapredict.com/). It compares groups of applicants. It cannot predict the decision on an individual application.

## Run the local package

Version 0.1.0 is prepared for review. It has not been published to npm or the MCP Registry. Use an archive you built or verified. The example requires Node.js 24.24.0 or newer in the 24.x line and pnpm 10.34.10.

In the [source checkout](https://github.com/JupitersLB/japan-visa-mcp), run the following commands.

```sh
pnpm install --frozen-lockfile --ignore-scripts
pnpm run package
```

Use the absolute path to the generated archive in your MCP client's configuration. The first launch may need to download dependencies from npm. After installation, the default tool uses labelled synthetic examples and needs no API key.

```json
{
  "mcpServers": {
    "japan-visa": {
      "command": "pnpm",
      "args": ["dlx", "/absolute/path/to/artifacts/japan-visa-mcp-0.1.0.tgz"]
    }
  }
}
```

The executable waits for MCP messages on standard input. Ask your client to call `compare_completion_month` for Tokyo permanent residence, submitted February 2025, with September 2025 as the report. Both reports estimate November 2025. The remaining wait drops from three months to two.

## Opt into live comparisons

Append `"--live"` to the arguments only if you want accepted questions to send group details to `www.jpvisapredict.com`. The HTTPS query includes bureau, category, submission month, basis and any explicit timing and report month. The service can log these fields. Avoid personal details. No credentials are needed.

The server identifies reconstructed evidence and reports when the pair is missing or incompatible. Live failures never fall back to invented reports.

The [source repository](https://github.com/JupitersLB/japan-visa-mcp) includes the comparison contract, examples and security policy. The MIT licence covers this package. The upstream forecast service and its data remain separate.
