# How the comparison works

[Run the example](../README.md#try-it) · [Measurements and trade-offs](benchmark.md)

A comparison answers one question about a group. It reports how the **estimated completion month** moved between two successive reporting cutoffs. It cannot establish an individual decision date or likelihood of approval.

## Service boundary

```mermaid
flowchart TD
    A["Assistant or example client"] <-->|"MCP over stdio"| B["Read-only comparison tool"]
    B --> C["Check group, timing, cutoff and basis"]
    C -->|"Incomplete or unsupported"| I["Structured result and short explanation"]
    C -->|"Valid question"| D{"Server mode"}
    D -->|"Default"| E["In-memory synthetic response"]
    D -->|"--live"| L{"Within local request limits?"}
    L -->|"No"| I
    L -->|"Yes"| F["Public Japan Visa Predictions comparison route"]
    F --> G["Private API selects two snapshots or reconstructs both cutoffs"]
    G --> F
    F --> H["Validate both reports and check arithmetic"]
    E --> H
    H --> I
    I --> B
```

The [server](../src/server.ts) selects its transport at startup. The caller cannot change it through the tool. The [client](../src/client.ts) discovers the tool and uses the SDK to validate structured answers against the advertised output schema.

- The default [simulator](../src/synthetic-api.ts) returns invented reports in memory. It requires no credentials or network access.
- With `--live`, the [transport](../src/live.ts) uses the website’s public HTTPS comparison route. It sends no credentials and rejects redirects. One request has a 15-second deadline and a 64 KiB decoded body limit. There are no retries or automatic switches to demo data.
- The [adapter](../src/endpoint.ts) checks both kinds of response against the same schema and consistency rules. The upstream service owns all forecasting, publication and reconstruction. No prediction engine or copy of the source dataset ships here.

### Input and traffic limits

The tool accepts at most six named fields. Bureau and category are limited to 32 characters each, submission to 16 (to allow month names for clarification), timing to eight and report to seven. Basis is an enumeration. The SDK caps its incoming stdio buffer at 128 KiB and closes the connection on overflow. The example CLI limits a JSON question to 4 KiB before parsing.

The [live limiter](../src/live-limits.ts) uses elapsed time, independently of the calendar clock used for reports. Each provider shares one budget across groups and reporting months. A third overlapping call returns `busy`. Once twelve requests have started within a rolling minute, another start returns `rate_limited` until a slot expires. Both outcomes have status `unavailable` and omit movement. A failed request counts towards the minute limit and frees its active slot. Local validation failures consume no budget. The simulator has no live limits.

These defaults suit interactive use. A fresh CLI invocation starts another server process. See [security and privacy](../SECURITY.md) for the scope of these controls.

### Where a change belongs

| Responsibility | Code |
| --- | --- |
| Register the tool, choose a provider and disclose network access | [server](../src/server.ts) and [tool](../src/tool.ts) |
| Validate inputs and select canonical group names before a lookup | [question](../src/question.ts) and [shared fields](../src/fields.ts) |
| Ask the selected provider once | [comparison](../src/comparison.ts), [provider interface](../src/provider.ts) and [endpoint](../src/endpoint.ts) |
| Check the upstream JSON shape, then validate identity, provenance and arithmetic | [API response](../src/api-response.ts), [evidence](../src/evidence.ts) and [calendar](../src/calendar.ts) |
| Present only validated fields to clients | [result](../src/result.ts) and [explanation](../src/describe.ts) |
| Change synthetic facts or encode a simulated response | [fixtures](../src/fixtures.ts) and [simulator](../src/synthetic-api.ts) |

The provider accepts a normalised question. Its transport takes a single request and returns a response. Tests can substitute the transport and clock without changing the tool, touching global time or calling the service. The SDK validates the final structure, while the explanation reads the same result.

## One request, two cutoffs

```mermaid
sequenceDiagram
    participant C as MCP client
    participant S as Comparison tool
    participant P as Japan Visa Predictions
    C->>S: tools/list
    S-->>C: Input and output schemas
    C->>S: compare_completion_month
    alt Missing submission year or invalid group
        S-->>C: Clarification or reason without a network call
    else Local live budget exhausted
        S-->>C: Busy or rate limited without a network call
    else Accepted live question
        S->>P: GET /api/predictions/compare
        P-->>S: Pair with basis or unavailable reason
        alt Missing, cleared or invalid evidence
            S-->>C: Reason without movement
        else Comparable pair
            S->>S: Check group, dates, model, provenance and arithmetic
            S-->>C: Completion months, movement and separate waits
        end
    end
```

## Supported groups

Live mode accepts the following bureaus and application categories. The tool also accepts their lower-case identifiers with underscores. The offline examples cover Tokyo permanent residence only.

- Bureaus include Chubu Airport, Fukuoka, Haneda Airport, Hiroshima, Kansai Airport, Kobe, Nagoya, Naha, Narita Airport, Osaka, Sapporo, Sendai, Takamatsu, Tokyo, Total and Yokohama. Total is the national aggregate.
- Categories are `activities-outside-scope`, `extension`, `permanent-residence`, `re-entry`, `residence-status-acquisition` and `status-change`.

## Comparison contract

| MCP input | GET parameter | Example or default |
| --- | --- | --- |
| `bureau` | `location` | `Tokyo` → `tokyo` |
| `category` | `application_type` | `permanent-residence` → `permanent_residence` |
| `submitted` | `submitted_from` | `2025-02` |
| `timing` | `submission_timing` | `early`, `mid` or `late`. Omit to let the service default to `mid` and set `timing_defaulted`. |
| `report` | `reporting_month` | Omit for the latest eligible report. The simulator uses February 2026 as its latest report. |
| `basis` | `basis` | `auto` by default, or require `published` or `reconstructed`. |

When the live question omits the report, the current month in Japan and the three preceding calendar months are eligible. An explicit report selects exactly that month and the one immediately before it. Missing reports never cause a search further back.

### Evidence rules

The model version is displayed to the caller, so it must be a numeric version with up to four components and an optional `v` prefix, or the fixed example label `example-1`. Other labels fail validation. Each pair must match the question and the requested timing. The response must identify adjacent cutoffs, consistent M7 versions and model signatures, and a single comparison basis.

| Basis | Required evidence |
| --- | --- |
| `published` | Two distinct release IDs with revision, publication time and input revision. A revised release identifies its predecessor. |
| `reconstructed` | One data revision, build and generation time for both estimates. Release IDs and publication details are null. Corrections can affect either estimate. |
| `auto` | Prefer a verified published pair. Reconstruction requires `missing_published_history` or `incompatible_model_versions` as the fallback reason. |

Only projected estimates on both sides allow movement. The adapter checks generation against the end of the reporting month in Japan, uses the later cutoff for a shared reconstruction, and checks uncertainty-band order. In live mode, neither report can have a generation or publication time later than the client's clock when it receives the response, even for a historical query. It rejects mixed provenance, incompatible pairs, silent changes of an explicit basis and inconsistent calendar arithmetic. The client can check internal consistency. Only the service can verify the underlying archive.

### Reading the result

The result identifies its live or synthetic source. Inside `outcome`, the fields `requestedBasis`, `resolvedBasis`, `timingDefaulted`, `fallbackReason` and `limitations` explain selection. Each side maps `p50_month` to `completionMonth` and available P20/P80 bounds to `band`. The tool retains `observed.completed` for the service's processed count. These counts cover an office and category across submission periods.

The February 2025 Tokyo permanent residence example with mid-month timing gives these synthetic figures.

| Reporting month | Received | Processed | Pending | Estimated completion | P20–P80 band | Months remaining |
| --- | ---: | ---: | ---: | --- | --- | ---: |
| 2025-08 | 81 | 57 | 462 | 2025-11 | 2025-10 to 2026-01 | 3 |
| 2025-09 | 77 | 82 | 457 | 2025-11 | 2025-10 to 2025-12 | 2 |

Calendar arithmetic uses `12 × year + month`. Subtract the previous estimate from the current estimate to check `changeMonths`. Subtract each report month from its own projected completion to check the remaining wait. Here **movement is zero** even though the upper band and observed activity changed. The counts cannot explain the outcome.

### When there is no comparison

An unavailable response reports a reason and, when the service identifies one, the affected cutoff. Where supplied, both sides retain the estimates, counts, limitations and provenance. A cleared group carries `clearanceMonth` and zero remaining months on that side. There is no movement or direction.

Missing or incompatible publication history in `published` mode produces `missing_published_history` or `incompatible_model_versions`. When `auto` uses reconstruction, the same code appears in `fallbackReason` alongside the reconstructed pair. An unavailable comparison never implies an unchanged forecast.

Invalid JSON or inconsistent evidence becomes `invalid_response`. A failed request, timeout, redirect, unexpected content type or oversized reply becomes `provider_error`. The tool never returns the upstream error body. Malformed tool arguments may fail SDK validation before the handler runs.
