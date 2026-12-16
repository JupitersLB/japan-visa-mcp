# Changelog

## Unreleased

- Automate MCP Registry updates after both npm release approvals. Verify the published package and signed provenance, retry delayed approvals hourly and check the public listing.

## 0.1.2

- Pass an explicit local path to npm so the release job stages the verified archive with signed provenance.
- Rehearse the staging step offline in CI and check the version and integrity reported by npm.
- Update the pnpm examples and source links for 0.1.2. The comparison tool is unchanged.

## 0.1.1 (tag only)

The build passed, but npm interpreted the archive path as a GitHub repository. Staging stopped before publication. The original tag remains available for inspection.

- Both READMEs now show how to start the published package with pnpm. The package guide links to the source tag.
- The [release workflow](.github/workflows/release.yml) requests signed npm provenance for the tested archive. See [how to verify a release](docs/delivery.md#verify-the-published-package).
- The comparison tool, synthetic examples and live API behaviour are unchanged.

## 0.1.0

[First milestone notes](docs/releases/0.1.0.md)

### Added

- Checks for every branch and pull request, full milestone verification and an optional npm staging flow for protected version tags.
- The [npm package](https://www.npmjs.com/package/japan-visa-mcp) includes a compiled CLI and synthetic examples. The repository includes package integrity checks and [MCP Registry metadata](server.json).
- A read-only `compare_completion_month` tool for local MCP clients. It compares consecutive monthly estimates for one applicant group and reports changes in completion month and remaining wait separately.
- A credential-free demo with labelled synthetic reports, plus opt-in live comparisons through Japan Visa Predictions.
- Evidence for both estimates, including report months, method and source. The tool asks for a missing submission year and explains when it cannot make a reliable comparison.
- A reproducible offline benchmark, automated tests and dependency checks. See the [security policy](SECURITY.md) for live request limits and private reporting.
