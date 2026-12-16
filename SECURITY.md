# Security policy

## Report a security issue privately

Use [GitHub private vulnerability reporting](https://github.com/JupitersLB/japan-visa-mcp/security/advisories/new). You can also open the repository’s **Security** tab and choose **Report a vulnerability**. Keep security reports out of public issues and pull requests.

Include the commit, Node.js version, operating system, whether you used the demo or live mode, the impact and the smallest reproducible example using invented data. Remove credentials, identifying details and service responses. Please use local fixtures for testing and leave the public service out of any load tests.

## Supported software

Use the latest reviewed milestone or current development branch with a patched **Node.js 24 LTS** runtime, at least 24.24.0 within the 24.x line. Check `node --version` in the environment that actually launches the server. The project pins its tested version in [.nvmrc](.nvmrc). Older runtimes are outside the supported configuration.

## Where data goes

- The server runs locally over standard input and output. It does not open a listening port. Start only a checkout you trust, with the minimum permissions needed. Keep local secrets out of the server environment.
- The default simulator uses invented data in memory. Only the operator can select `--live` at startup. The tool cannot select a destination.
- In live mode a valid question makes one HTTPS GET request to `www.jpvisapredict.com`. The URL contains the bureau, category, submission month and basis. The server includes timing and report month only when supplied. It sends no credentials or chat transcript.
- HTTPS encrypts the request in transit. The service sees the URL. For example, a bureau, an uncommon application category and a submission month might match details someone posted publicly. Together they could help someone recognise the applicant.
- Service access logs can record query strings. Shell history and MCP clients can retain input and output. Do not supply names, contact details, application numbers, documents, account details or API keys.

## Package integrity

The checkout is marked private to prevent accidental publication. Use `pnpm run package` to produce a local archive from reviewed source. It stages only newly compiled server modules, the package guide, licence and an allowlisted manifest. The build checks the archive’s file list and manifest, rejects links and install hooks, and verifies the CLI’s executable permission and Node.js shebang. A SHA-256 digest identifies the bytes you inspected. Compare it with a digest from a trusted source before installing a transferred copy.

[CI](.github/workflows/ci.yml) has read-only repository access. Every branch and pull request runs a blocking dependency audit and offline tests. Full verification also checks installation with lifecycle scripts disabled and validates Registry metadata.

The [release workflow](.github/workflows/release.yml) can request npm staging only for a protected version tag after verification. This requires explicit repository opt-in and a separately configured, approval-protected `npm-production` environment. Only that job receives OIDC permission in the release workflow. It downloads the tested archive by ID, verifies its digest and runs no project scripts. Use stage-only npm trust, restrict tag creation and require maintainer review with two-factor authentication. See [release controls and first publication](docs/delivery.md) before enabling staging.

The separate [Registry workflow](.github/workflows/registry.yml) verifies the public npm archive and its signed provenance from protected `master`. Only a missing, newer listing can start its isolated OIDC job. That job runs a digest-pinned publisher without a checkout or project dependencies. It cannot use the npm staging trust. See [Registry verification and recovery](docs/delivery.md#automatic-mcp-registry-updates).

## Limits and failure handling

Each live process allows two active comparisons and twelve starts per rolling minute. There is no waiting queue or automatic retry. These safeguards cover that process only. A separate process has a separate budget. A shared service needs independent controls.

The client rejects redirects, unexpected HTTP responses, decoded bodies over 64 KiB and requests exceeding 15 seconds. Only validated fields contribute to a result. Unexpected service messages and exceptions stay out of answers. Treat tool results as data. A comparison cannot authorise an action or establish an individual visa decision.

See [the protocol and evidence rules](docs/architecture.md) and [the checks contributors can run](CONTRIBUTING.md#security-checks).
