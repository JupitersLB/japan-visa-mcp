# How the comparison works

[Run the example](../README.md#try-it) · [Measurements and trade-offs](benchmark.md)

A comparison answers one question about a group. It reports how the **estimated completion month** moved between two successive reporting months. It never estimates the likelihood of approval.

## Service boundary

```mermaid
flowchart TD
    A["Assistant or example client"] <-->|"MCP over stdio"| B["Read-only comparison tool"]
    B --> C["Validate the group, timing, cutoff and basis"]
    C --> D["One comparison request"]
    D --> E["In-process synthetic response"]
    D -.->|"Future authorised transport"| F["Japan Visa Predictions API"]
    F -.-> G["Private forecasts and historical releases"]
    E --> H["Validate the response and check calendar arithmetic"]
    H --> I["Return structured evidence and a short explanation"]
    I --> B
```

The solid path works offline after installation. The dotted path is prospective. The checkout contains no forecast engine or immigration data.

- [The client](../src/client.ts) starts [the server](../src/server.ts) as a child process. Discovery lets the SDK validate structured answers against the advertised output schema.
- [The tool](../src/tool.ts) checks the question and [maps its fields](../src/comparison.ts). An unclear submission year prompts a question before any request.
- [The adapter](../src/endpoint.ts) sends one standard `Request` to an injected function. The server supplies only [the simulator](../src/synthetic-api.ts), which returns a JSON `Response` in memory. No network fetch, credentials or server configuration are involved.
- A single response carries both estimates and the service's choice of evidence. The tool cross-checks the response. It never combines separate historical lookups or runs a forecasting model.

## One request, two cutoffs

```mermaid
sequenceDiagram
    participant C as MCP client
    participant S as Comparison tool
    participant P as Synthetic API
    C->>S: tools/list
    S-->>C: Input and output schemas
    C->>S: compare_completion_month
    alt Submission year missing
        S-->>C: Ask for year and month
    else Valid question
        S->>P: GET /predictions/compare
        P-->>S: Pair with basis or unavailable reason
        alt Missing, cleared or invalid evidence
            S-->>C: Reason without movement
        else Comparable pair
            S->>S: Check group, dates, model, provenance and arithmetic
            S-->>C: Completion months, movement and separate waits
        end
    end
```

## Proposed API contract

These field names, reason codes and examples describe a **synthetic draft**. Live compatibility still needs checking against the upstream API schema. The simulator uses `source: "synthetic"` even for a simulated published pair. All identifiers, dates and counts are invented.

| MCP input | GET parameter | Example or default |
| --- | --- | --- |
| `bureau` | `location` | `Tokyo` → `tokyo` |
| `category` | `application_type` | `permanent-residence` → `permanent_residence` |
| `submitted` | `submitted_from` | `2025-02` |
| `timing` | `submission_timing` | `early`, `mid` or `late`. Omit to let the service default to `mid` and set `timing_defaulted`. |
| `report` | `reporting_month` | Omit for the latest eligible report, fixed at `2026-02` here. |
| `basis` | `basis` | `auto` by default, or require `published` or `reconstructed`. |

To inspect the simulated wire responses before MCP formatting, run this in the checkout. The three requests exercise a published pair, an automatic reconstruction and an unavailable published comparison.

```sh
node --input-type=module <<'JS'
import { requestComparison } from './src/endpoint.ts'
import { syntheticResponse } from './src/synthetic-api.ts'

for (const [report, basis] of [['2026-02', 'published'], ['2026-01', 'auto'], ['2026-01', 'published']]) {
  const query = { submitted: '2025-02', timing: 'mid', report, basis }
  const reply = await requestComparison(query, syntheticResponse)
  console.log(JSON.stringify(reply, null, 2))
}
JS
```

### Evidence rules

A `compared` response echoes the group, requested basis, effective timing and adjacent cutoffs. Both forecasts must describe the same group and M7 version. Each side supplies its own reporting month, observed counts, model version, input revision, timestamps and provenance.

| Basis | Required evidence |
| --- | --- |
| `published` | Two complete synthetic releases with distinct IDs, revisions and publication times. |
| `reconstructed` | Both estimates use the same dataset revision. Generation time records the replay. Release IDs, publication times and release status are null. Later corrections may affect both results. |
| `auto` | Prefer the published pair. A reconstructed pair requires a `fallback_reason` of `missing_published_history` or `incompatible_version`. |

For this draft, generation must follow the end of the reporting month in Japan. Both reconstructed estimates use the later cutoff for this check because they share one input revision. Separate published releases must have distinct publication instants.

The tool rejects mixed pairs, silent switches of an explicit basis, incorrect reporting months, inconsistent waits or movement, and out-of-order uncertainty bands. An outage never triggers local reconstruction. Only the upstream service can establish coverage, freshness or actual publication.

### Reading the result

The tool returns a synthetic source label and an `outcome`. For a comparison, `requestedBasis`, `resolvedBasis`, `timingDefaulted` and `fallbackReason` explain the selection. Each side maps `p50_month` to `completionMonth` and any P20/P80 bounds to `band`. With neither bound the band is omitted. The tool retains the existing `observed.completed` field for the service's `processed` count. Observations cover the bureau and application category, separately from the submission group estimate.

For the February 2025 Tokyo permanent residence example with mid-month timing, the synthetic response gives the following figures.

| Reporting month | Received | Processed | Pending | Estimated completion | p20–p80 band | Months remaining |
| --- | ---: | ---: | ---: | --- | --- | ---: |
| 2025-08 | 81 | 57 | 462 | 2025-11 | 2025-10 to 2026-01 | 3 |
| 2025-09 | 77 | 82 | 457 | 2025-11 | 2025-10 to 2025-12 | 2 |

Calendar arithmetic uses `12 × year + month`. Subtract the previous estimate from the current estimate to check `change_months`. Subtract each report month from its own estimate to check `remaining_months`. Here **movement is zero** even though the upper band and recorded activity changed. The tool cannot infer causes from the counts.

### When there is no comparison

A valid `unavailable` response supplies `reason_code` and `reason_params.reporting_month`. The tool returns `reason`, `affectedReport` and a short explanation without a change or direction. A cleared queue also carries `clearanceMonth`. This describes the modelled group queue and says nothing about any applicant's decision.

Invalid JSON or inconsistent evidence becomes `invalid_response`. A failed request becomes `provider_error`. The tool never copies an upstream exception or error body into the answer. Malformed tool arguments can fail SDK validation before the handler runs.
