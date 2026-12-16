# Contributing to Japan Visa MCP

Start with the [offline example](README.md#try-it). The project uses Node.js 24 LTS (24.24.0 or newer in the 24.x line), pnpm, TypeScript modules and the built-in Node test runner.

To work on the development branch, clone it directly.

```sh
git clone --branch setup-mcp https://github.com/JupitersLB/japan-visa-mcp.git
cd japan-visa-mcp
```

## Check a change

```sh
pnpm install --frozen-lockfile --ignore-scripts
pnpm run check
```

`pnpm run check` runs `git diff --check HEAD` for whitespace errors in tracked changes, then `pnpm run typecheck`, the test suite and the offline benchmark. The benchmark checks answers before timing them. It fails on an incorrect answer and has no machine-specific latency threshold. Stage new files before the final check so Git includes them.

[CI](.github/workflows/ci.yml) runs on pushes and pull requests to `setup-mcp` and `master`. It installs the locked dependencies with install scripts disabled, runs `pnpm run check` and exercises `pnpm run demo`. All three use the Node.js version in [.nvmrc](.nvmrc). The tests, benchmark and demo use synthetic data and require no access to Japan Visa Predictions.

### Test at the boundary

`pnpm test` runs both suites. Keep tests offline and credential-free. The live-mode tests supply controlled HTTP responses, including when the client starts a separate server process.

| Command | What it exercises |
| --- | --- |
| `pnpm run test:e2e` | The CLI and real MCP client and server over stdio, including discovery, answers and invalid input |
| `pnpm run test:integration` | Request construction, validation, reporting dates, transport failures, request limits and benchmark scoring |

Add a `*.test.ts` file under [test/e2e](test/e2e) for behaviour a user can see or [test/integration](test/integration) for interactions between components. Cover ordinary helpers through those paths. Reserve isolated unit tests for exceptionally complex logic that is hard to exercise through either boundary.

Run one file with `node --test test/integration/reporting.test.ts`. Use `pnpm run demo` to read the explanations a client receives.

## Security checks

Run `node --test test/integration/{security,limits,live}.test.ts test/e2e/cli.test.ts` to check input boundaries, safe output, traffic limits and transport behaviour with controlled responses.

Run the advisory check separately. It sends dependency metadata to the package registry and reads the lockfile without installing packages. Corepack verifies the pnpm hash pinned in `package.json`. Frozen installs use the integrity values in `pnpm-lock.yaml`.

```sh
pnpm audit --audit-level=low
```

The [read-only workflow](.github/workflows/dependency-audit.yml) checks the lockfile on pushes and pull requests to `setup-mcp` and `master`. GitHub Dependabot alerts monitor the default branch. GitHub secret scanning and push protection cover supported credential patterns. Always inspect the staged diff. Keep raw captures and credentials out of Git.

Report a suspected security issue using the [private reporting instructions](SECURITY.md). Do not post sensitive details in public CI logs.

## Code conventions

- Write TypeScript that Node can run directly. Use `import type` for types and keep the explicit `.ts` extension in relative imports. There is no build step.
- Run `pnpm run typecheck` for strict checks across the server, clients, tests and benchmark. Infer types from the validation schemas. Check untrusted values at runtime before using them.
- Follow [.editorconfig](.editorconfig). Use UTF-8, LF, two spaces, single quotes and no trailing semicolons. Aim for 120 characters or fewer per TypeScript line.
- Use named exports. Group Node imports, packages and local modules in that order. Use camelCase in TypeScript and keep public API field names at the boundary that owns them.
- Prefer named arrow functions assigned to `const`. Use method syntax for class overrides that call `super`.
- Keep a function focused on one decision. Name units and dates precisely, such as `changeMonths`, `generatedAt` and `deadlineMs`. Document the reason for an unusual rule.
- Pass the provider to the tool and the transport and clock to the provider. Keep calendar calculations and evidence checks deterministic. Only [the live transport](src/predictions/live.ts) makes network calls.
- Share vocabulary and defaults in [fields.ts](src/comparison/fields.ts). Define the external JSON shapes independently for the [upstream API](src/predictions/response.ts) and [MCP client](src/comparison/result.ts). Map accepted fields explicitly. Never forward an unchecked response or error body.
- Keep stdout available for the MCP protocol in server processes. The example client owns terminal output.

## Changing behaviour

1. Write down the expected answer for the affected group and reports. For a new example, add invented observations to [fixtures.ts](src/demo/fixtures.ts) and calculate the expected result independently in [cases.ts](examples/cases.ts).
2. Cover the successful path and a case where the tool must withhold a comparison. For a contract change, exercise discovery, structured content and the readable answer through [the stdio client](test/e2e/stdio.test.ts).
3. Keep live and synthetic sources distinct. Test that unsuitable input triggers zero requests, a supported question triggers one, and transport failures give a safe reason. Preserve the distinction between a missing publication and an estimate reconstructed later.
4. Update [the request flow](docs/architecture.md) and runnable examples when their behaviour changes. For new measurements, record the revision, environment, sample sizes and limitations alongside the command.

Use only invented data in examples and tests. Leave out personal information, credentials, captured service responses and private forecasting code. The upstream service owns the forecasts.
