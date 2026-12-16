# From a branch to a release

[Local checks](../CONTRIBUTING.md#check-a-change) · [Package integrity](../SECURITY.md#package-integrity) · [Run an archive](distribution.md)

[CI](../.github/workflows/ci.yml) checks every branch. Pull requests use their target to select the checks. A push to `master` produces a tested archive for inspection. **Merging never publishes a package.**

```mermaid
flowchart TD
    A["Branch push or pull request"] --> B["Dependency audit"]
    B --> C["Types, offline tests and package inspection"]
    C --> D{"Master push, PR into master or merge queue?"}
    D -->|Yes| E["Benchmark, demo, installed CLI and Registry schema"]
    D -->|No| F["Development checks complete"]
    E -->|Master push| G["Keep archive and SHA-256 for review"]
    T["New version tag"] --> H["Audit and verify tag, commit and master history"]
    H --> I["Repeat full checks on the tagged commit"]
    I --> J["Keep tested archive and SHA-256"]
    J -->|Protected tag and explicit opt-in| K["Environment approval"]
    K --> L["Verify digest and stage on npm"]
    L --> M["Maintainer review and 2FA"]
    M --> N["Verify public package before MCP registration"]
```

Full CI also runs the staging script against a copy of the archive in an isolated directory. npm runs offline in dry-run mode without credentials. CI checks the version and SHA-512 integrity that npm reports. Actual signing and staging require the protected job.

## Prepare a milestone

1. Require the dependency audit and MCP checks on pull requests into `master`. Use the check names reported by GitHub after the first run. Restrict changes to workflows, the package allowlist and the Registry entry through review.
2. Update the version in [package.json](../package.json), both versions in [server.json](../server.json) and the pnpm examples in the [README](../README.md) and [package guide](distribution.md), including the source tag and tarball name. Review the release notes and package instructions, including any wording about publication status.
3. Merge the reviewed change. Inspect the successful `master` run's archive, file list and digest. Create a protected `vX.Y.Z` tag on the chosen milestone only after release approval.

The [release workflow](../.github/workflows/release.yml) accepts new version tags. Its [guard](../scripts/verify-release.ts) requires the exact package version, event commit, checked-out commit and tag target to agree. The commit must be on the first-parent history of `origin/master`. A merged topic commit on its own cannot qualify. Moved or deleted tags do not trigger delivery.

## Inspect the candidate

Download the artifact from the successful **tag run**. The name includes the commit and run attempt. Extract it, then run these commands from the extracted directory on macOS or Linux.

```sh
shasum -a 256 -c SHA256SUMS
tar -tzf japan-visa-mcp-*.tgz
tar -xOzf japan-visa-mcp-*.tgz package/package.json
```

Compare the digest with the one printed by the package build in the same run. Review the installed CLI results and test the archive locally. Artifacts have a requested retention of 14 days.

## First npm release

Leave `NPM_STAGING_ENABLED` unset. npm requires an existing package to [configure trust](https://docs.npmjs.com/cli/v11/commands/npm-trust/). Confirm the package name, account and two-factor authentication before the first release. Even [staging a new package](https://docs.npmjs.com/staged-publishing/) creates a public placeholder. Wait for explicit approval before doing so.

For that first release, an authorised maintainer can use npm CLI 11.15.0 or later to stage the exact reviewed tarball with `npm stage publish ./japan-visa-mcp-X.Y.Z.tgz --access public --ignore-scripts`. Replace the version with the approved one. The repository root stays private to npm. Review the staged contents and digest before approving with 2FA.

## Trusted staging for later releases

The following controls require configuration by the repository and npm owners. The workflow does not configure them.

1. Protect `v*` tags with a GitHub ruleset. Restrict creation and prevent updates and deletions. Protect `master` and require review of release code.
2. Create the [GitHub environment](https://docs.github.com/en/actions/how-tos/deploy/configure-and-manage-deployments/manage-environments) `npm-production`. Restrict it to version tags, require a reviewer and disable bypass. Verify the approval rules before enabling staging.
3. Configure [npm trusted publishing](https://docs.npmjs.com/trusted-publishers/) for GitHub Actions with owner `JupitersLB`, repository `japan-visa-mcp`, workflow `release.yml` and environment `npm-production`. Allow staging only. Keep direct publishing and dist-tag management disabled. Do this shortly before the intended release because unused trust configurations expire.
4. Set the GitHub **repository variable** `NPM_STAGING_ENABLED` to `true`. Remove it to disable future staging. No npm token belongs in the repository.

Only the environment job can request an OIDC token. It downloads the artifact by ID from the same run, checks the digest from the verification job and submits the tested tarball to npm staging. It has no checkout or dependency installation. If a run fails, check npm for a pending or published version before retrying. Review and approve staged versions on npm with 2FA.

## Verify the published package

For releases from 0.1.2 onwards, check the **Provenance** section on [npm](https://www.npmjs.com/package/japan-visa-mcp). Follow the source and build links to confirm the exact commit behind the protected tag and the successful `release.yml` run in this repository. The first release, 0.1.0, was staged manually and has no npm provenance statement.

From the directory containing the verified tag archive, set the version under review and compare the registry integrity value with the local SHA-512 digest.

```sh
version=0.1.2
file="japan-visa-mcp-$version.tgz"
expected="sha512-$(openssl dgst -sha512 -binary "$file" | openssl base64 -A)"
test "$(pnpm view "japan-visa-mcp@$version" dist.integrity --registry=https://registry.npmjs.org)" = "$expected"
pnpm view "japan-visa-mcp@$version" mcpName dist.attestations --json --registry=https://registry.npmjs.org
```

Check that `mcpName` matches [server.json](../server.json) at the tag. Stop if the integrity check fails, the attestation is missing or the source differs. Recheck the published CLI with the [synthetic example](../README.md#example-comparison).

## MCP Registry handoff

Registry versions are published separately and may lag behind npm. The [MCP Registry](https://modelcontextprotocol.io/registry/quickstart) verifies package ownership against npm. An authorised maintainer can then submit the tagged `server.json` separately. Neither MCP registration nor a GitHub Release runs automatically.
