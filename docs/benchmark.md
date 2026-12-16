# Measuring a complete question

[How the server works](architecture.md) · [Run the demo](../README.md#try-it)

From a [fresh checkout](../README.md#try-it) with the supported Node.js 24 LTS runtime, run the following commands. No service credentials are needed.

```sh
pnpm install --frozen-lockfile --ignore-scripts
pnpm test
pnpm run benchmark
```

Use `pnpm run benchmark --samples` to include every latency sample. The first JSON line reports the corpus score and request costs. The second reports the environment, sample sizes and percentiles. With `--samples` a third line contains the raw milliseconds in execution order.

## Reference run

Measured at [7351af0](https://github.com/JupitersLB/japan-visa-mcp/commit/7351af01e6c32ad019161b874b7427a27c5de608) on 16 December 2026 with an Apple M4 Pro, macOS 26.5.1 (Darwin 25.5.0, arm64), Node.js 24.24.0, pnpm 10.34.10 and the [locked dependencies](../pnpm-lock.yaml). The official MCP client and server packages were both 2.5.0, using stdio. All data came from the [synthetic provider](../src/demo/transport.ts). To repeat this run using the same code, select `git switch --detach 7351af0` in a fresh clone before `pnpm install --frozen-lockfile --ignore-scripts`.

| Comparison tool | Completed questions | p50 | p95 |
| --- | ---: | ---: | ---: |
| Fresh server and SDK connection | 78 / 78 | 138.300 ms | 147.949 ms |
| Reused server and connection | 1,300 / 1,300 | 0.149 ms | 0.324 ms |

All 26 distinct questions matched the expected results. There were **6 correct movements, 3 correct unchanged estimates and 17 justified abstentions**. False changes, missed changes and unsupported comparisons were all zero. The timed repetitions measure latency and repeatability. They add no independent correctness cases.

One pass used **26 tool calls** and **20 simulated comparison requests**, with 4,055 request bytes and 41,852 response bytes. There were zero live upstream calls and no timeouts. Timings will vary across machines and runs.

## Why one comparison tool

The current adapter asks for both estimates in one response. The upstream service selects one basis for the pair. The original tool read two individual reports for every valid question.

The following [original prototype comparison](https://github.com/JupitersLB/japan-visa-mcp/blob/2cb597b23816679600cc8170f62d16fb376992a7/docs/benchmark.md) predates the endpoint adapter. These historical measurements describe the original JavaScript prototypes. Both started from the same revision and used the same SDK, lockfile, client transport, 16 questions, fixtures, comparison rules and measurement harness. The comparison tool ran first and the lookup design second, sequentially on the same machine. Each returned three correct changes, one correct steady answer and twelve justified abstentions. Neither reported a false, missed or unsupported comparison.

| Prototype | Calls | Fixture reads | Request bytes | Response bytes | Cold p50 / p95 (ms) | Warm p50 / p95 (ms) |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Server comparison | 16 | 20 | 2,450 | 12,756 | 92.001 / 100.572 | 0.150 / 0.259 |
| Client with two lookups | 20 | 20 | 3,026 | 9,476 | 85.832 / 92.328 | 0.180 / 0.285 |

Each prototype produced 48 cold and 800 warm samples. The lookup client resolves six invalid or ambiguous questions locally, then requests two reports in parallel for each of ten valid queries. Its results carry less text over MCP because the client assembles the final answer. The single-tool client sends every question to the server, including the six that need no reads.

**The server comparison keeps the checks consistent across clients.** Any MCP client can ask once, including one that knows nothing about pairing historical estimates. Two lookups could serve a client that needs individual snapshots, but each consumer would have to implement pairing, compatibility checks and the explanation. The lower cold median for lookups and lower warm median for the comparison tool are observations from one run. They are too sensitive to workload and run order to settle the choice.

The command above runs the current implementation. The earlier experiment used a smaller corpus and different response fields, so these timings cannot establish a speed improvement. The alternative implementation was kept local.

## What counts as a correct answer

The [26 fixed questions](../examples/cases.ts) use hand-calculated expectations. The oracle contains no calls to the comparison code. The SDK client lists tools and validates the structured results. [Protocol tests](../test/e2e/stdio.test.ts) also check text, evidence and input validation. The [benchmark integration test](../test/integration/benchmark.test.ts) swaps and alters real stdio replies to verify that the scorer catches incorrect answers.

| Case | Expected observation |
| --- | --- |
| Mid-February 2025, reports ending in August and September | +1 and 0 months respectively. Remaining waits change from 3 to 3 and 3 to 2. |
| Mid-May 2025, reports ending in October | December → November 2025, one month earlier. The wait falls from 3 months to 1. |
| Mid-February 2024, reports ending in January 2025 | The December and January reports estimate January and March 2025 respectively. The signed difference is +2. |
| Missing prior or current, different methods, stale or incomplete evidence, failed provider | Six distinct reasons for withholding a comparison |
| Latest and explicit February 2026 published estimates | May → April, one month earlier. The same question on reconstructed evidence stays at April. |
| January 2026 version mismatch and December 2025 missing publication | Automatic replay with a specific fallback reason. Published-only calls abstain. |
| Incomplete replay evidence, cleared queue, submission after previous report | Withhold movement and direction |
| Missing year or submission, invalid month, unknown bureau, category or timing | Two clarification requests and four unsupported inputs |

For a correct comparison the signed movement, direction, basis, fallback reason, both estimated dates and both waits must match. A false change is a non-zero delta on a steady case. A missed change means zero or no comparison on a moving case. The wrong sign or magnitude also fails exact scoring. A justified abstention has the expected status and reason with no delta or direction. Any comparison on an abstention case counts as unsupported. The [scorer](../benchmark/score.ts) reports failed case names and the run exits unsuccessfully on a mismatch.

The unsupported count measures structured comparisons. It cannot detect arbitrary misleading prose. Review of the fixed answers checked for individual predictions, approval claims and unsupported causes. A free-form assistant would need a separate evaluation.

## How the measurements work

- **Cold** starts just before creating an SDK client and a fresh server process. It includes stdio initialisation, tool discovery, the first question and response validation. The harness process and its imports are already loaded. Teardown and assertions are outside the timer.
- **Warm** reuses one connection. After one untimed pass it runs 50 passes in the same order, one question at a time. Timing starts before the question and ends when the answer returns. Each timed structured outcome must equal its checked reference. Cold uses three passes. Quantiles use nearest rank, `ceil(p × n)`, in milliseconds. Each successful run includes every sample. A thrown error or timeout aborts the run.
- **Cost per corpus** comes from a separate untimed pass. The [trace server](../benchmark/trace-server.ts) counts simulated endpoint requests in `fixtureReads`, including missing and failed responses. The client counts tool calls and UTF-8 bytes of JSON-serialised call parameters and SDK results. Excluded are protocol envelopes, discovery, stderr tracing and process startup. No requests go to the upstream service.
- **Limits** include a small synthetic corpus, repeated inputs, local scheduling and cache effects. There are no live-service timings here. Network latency, forecast accuracy, model quality, tokens and billed costs are unknown. The test makes no model calls and uses no paid services.
