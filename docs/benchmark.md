# Measuring a complete question

[How the server works](architecture.md) · [Run the demo](../README.md#try-it)

From a [fresh checkout](../README.md#try-it) with Node.js 24 (24.12.0 or later within 24.x), run the following commands. No service credentials are needed.

```sh
pnpm install --frozen-lockfile --ignore-scripts
pnpm test
pnpm run benchmark
```

Use `pnpm run benchmark --samples` to include every latency sample. The first JSON line reports the corpus score and request costs. The second reports the environment, sample sizes and percentiles. With `--samples` a third line contains the raw milliseconds in execution order.

## Reference run

Measured at [2cb597b](https://github.com/JupitersLB/japan-visa-mcp/commit/2cb597b23816679600cc8170f62d16fb376992a7) on 16 December 2026 with an Apple M4 Pro, macOS 26.5.1 (Darwin 25.5.0, arm64), Node.js 24.24.0, pnpm 10.34.10 and the [locked dependencies](../pnpm-lock.yaml). The official MCP client and server packages were both 2.5.0, using stdio and negotiated protocol 2025-11-25. All data came from the [synthetic provider](../src/synthetic-api.ts).

| Shipped comparison tool | Completed questions | p50 | p95 |
| --- | ---: | ---: | ---: |
| Fresh server and SDK connection | 48 / 48 | 112.073 ms | 119.942 ms |
| Reused server and connection | 800 / 800 | 0.107 ms | 0.199 ms |

All 16 distinct questions matched the expected results. There were **3 correct movements, 1 correct unchanged estimate and 12 justified abstentions**. False changes, missed changes and unsupported comparisons were all zero. The timed repetitions measure latency and repeatability. They add no independent correctness cases.

One pass used **16 tool calls** and **20 fixture reads**, with 2,450 request bytes and 12,705 response bytes. There were zero live upstream calls and no timeouts. Timings will vary across machines and runs.

## Why one comparison tool

These historical measurements describe the original JavaScript prototypes. Both started from the same revision and used the same SDK, lockfile, client transport, 16 questions, fixtures, comparison rules and measurement harness. The comparison tool ran first and the lookup design second, sequentially on the same machine. Each returned three correct changes, one correct steady answer and twelve justified abstentions. Neither reported a false, missed or unsupported comparison.

| Prototype | Calls | Fixture reads | Request bytes | Response bytes | Cold p50 / p95 (ms) | Warm p50 / p95 (ms) |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Server comparison | 16 | 20 | 2,450 | 12,756 | 92.001 / 100.572 | 0.150 / 0.259 |
| Client with two lookups | 20 | 20 | 3,026 | 9,476 | 85.832 / 92.328 | 0.180 / 0.285 |

Each prototype produced 48 cold and 800 warm samples. The lookup client resolves six invalid or ambiguous questions locally, then requests two reports in parallel for each of ten valid queries. Its results carry less text over MCP because the client assembles the final answer. The single-tool client sends every question to the server, including the six that need no reads.

**The server comparison keeps the checks consistent across clients.** Any MCP client can ask once, including one that knows nothing about pairing historical estimates. Two lookups could serve a client that needs individual snapshots, but each consumer would have to implement pairing, compatibility checks and the explanation. The lower cold median for lookups and lower warm median for the comparison tool are observations from one run. They are too sensitive to workload and run order to settle the choice.

The table records the original prototype comparison. The shipped text also reports observed completions, so its byte count differs. The command above runs the selected implementation. The alternative implementation was kept local. To repeat the alternative design independently, expose a read-only lookup for a single group and reporting month, prepare and validate the input in the client, fetch both snapshots concurrently and run the same comparison and formatting in that client. Keep the [case table](../examples/cases.ts) and [measurement loop](../benchmark/run.ts) fixed.

## What counts as a correct answer

The [16 fixed questions](../examples/cases.ts) use hand-calculated expectations. The oracle contains no calls to the comparison code. The SDK client lists tools and validates the structured results. [Protocol tests](../test/stdio.test.ts) also check text, evidence and input validation. [Scorer tests](../test/score.test.ts) deliberately feed in wrong answers.

| Case | Expected observation |
| --- | --- |
| Mid-February 2025, reports ending in August, September and October | +1, 0 and −1 month respectively. Remaining waits change from 3 to 3, 3 to 2 and 2 to 0. |
| Mid-February 2024, reports ending in January 2025 | The December 2024 estimate moves to February 2025. The signed difference is +2. |
| Missing prior or current, different versions, stale or partial release, failed provider | Six distinct reasons for withholding a comparison |
| Missing year or submission, invalid month, unknown bureau, category or timing | Two clarification requests and four unsupported inputs |

For a correct comparison the signed movement, both estimated dates and both waits must match. A false change is a non-zero delta on a steady case. A missed change means zero or no comparison on a moving case. The wrong sign or magnitude also fails exact scoring. A justified abstention has the expected status and reason and no delta. Any comparison on an abstention case counts as unsupported. The [scorer](../benchmark/score.ts) reports failed case names and the run exits unsuccessfully on a mismatch.

The unsupported count measures structured comparisons. It cannot detect arbitrary misleading prose. Review of the fixed answers checked for individual predictions, approval claims and unsupported causes. A free-form assistant would need a separate evaluation.

## How the measurements work

- **Cold** starts just before creating an SDK client and a fresh server process. It includes stdio initialisation, tool discovery, the first question and response validation. The harness process and its imports are already loaded. Teardown and assertions are outside the timer.
- **Warm** reuses one connection. After one untimed pass it runs 50 passes in the same order, one question at a time. Timing starts before the question and ends when the answer returns. Each timed structured outcome must equal its checked reference. Cold uses three passes. Quantiles use nearest rank, `ceil(p × n)`, in milliseconds. Each successful run includes every sample. A thrown error or timeout aborts the run.
- **Cost per corpus** comes from a separate untimed pass. The [trace server](../benchmark/trace-server.ts) counts fixture reads, including missing and failed reads. The client counts tool calls and UTF-8 bytes of JSON-serialised call parameters and SDK results. Excluded are protocol envelopes, discovery, stderr tracing and process startup. No requests go to the upstream service.
- **Limits** include a small synthetic corpus, repeated inputs, local scheduling and cache effects. There are no live-service timings here. Network latency, forecast accuracy, model quality, tokens and billed costs are unknown. The test makes no model calls and uses no paid services.
