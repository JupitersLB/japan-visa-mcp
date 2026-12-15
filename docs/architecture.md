# How the comparison works

[Run the example](../README.md#try-it) · [Measurements and trade-offs](benchmark.md)

A comparison answers one question about one group. The tool reports how the **estimated completion month** moved between two successive releases. It never estimates the likelihood of approval.

## Service boundary

```mermaid
flowchart TD
    A["Assistant or example client"] <-->|"MCP over stdio"| B["Read-only comparison tool"]
    B --> C["Validate group and reporting month"]
    C --> D["Read two consecutive reports"]
    D --> E["Report provider"]
    E --> F["Synthetic fixtures in this checkout"]
    E -.->|"Future authorised adapter only"| G["Japan Visa Predictions API"]
    G -.-> H["Private forecasting service"]
    D --> I["Check the returned evidence"]
    I --> J["Calculate calendar differences or give a reason"]
    J --> K["Validate structured output and format text"]
    K --> B
```

The solid path works offline after installation. The dotted path describes a possible integration. No network client, private forecasting code or immigration data is bundled here.

- [The client](../src/client.ts) starts [the server](../src/server.ts) as a child process. It lists the tools before calling one, so the [official SDK](https://github.com/modelcontextprotocol/typescript-sdk) can validate the structured answer against the advertised output schema.
- [The tool](../src/tool.ts) accepts just the group and the current reporting cutoff. The [comparison code](../src/comparison.ts) derives the preceding month, including across January, and asks for both snapshots in parallel. Each read takes a group and a month and returns a snapshot or `null` for missing evidence. A provider exception becomes a generic failure reason.
- [The provider](../src/synthetic-api.ts) returns copies of invented records. Only synthetic provenance is accepted. A future adapter needs an authorised source of comparable snapshots or verified reconstructions at both cutoffs, with explicit provenance and corresponding validation. Changing a statistics window cannot establish what a past release predicted.

## One request, two cutoffs

```mermaid
sequenceDiagram
    participant C as MCP client
    participant S as Comparison tool
    participant P as Report provider
    C->>S: tools/list
    S-->>C: Input and output schemas
    C->>S: compare_completion_month for September 2025
    alt Submission year missing
        S-->>C: Ask for year and month, no reads
    else Valid group and cutoff
        par Prior report
            S->>P: August 2025, same group and timing
            P-->>S: Prior snapshot or missing
        and Current report
            S->>P: September 2025, same group and timing
            P-->>S: Current snapshot or missing
        end
        alt Prior absent or evidence incompatible
            S-->>C: Reason without a month change
        else Both snapshots comparable
            S->>S: Check identity, dates, status and method
            S-->>C: November unchanged, wait falls from 3 to 2 months
        end
    end
```

A malformed tool call can fail MCP input validation. An understood request can instead produce `clarification`, `unavailable` or `compared`. A comparison requires both releases to be complete and match the requested bureau, category, submission month, timing and exact cutoffs. The method identifier and version must match. A stale release, missing prior, invalid band or different estimator cannot silently turn into a zero.

## Reading the result

For the mid-February 2025 Tokyo permanent residence example, the fixture reports contain the following values.

| Reporting month | Received | Completed | Pending | Estimated completion | p20–p80 band | Months remaining |
| --- | ---: | ---: | ---: | --- | --- | ---: |
| 2025-08 | 81 | 57 | 462 | 2025-11 | 2025-10 to 2026-01 | 3 |
| 2025-09 | 77 | 82 | 457 | 2025-11 | 2025-10 to 2025-12 | 2 |

Calendar arithmetic uses `12 × year + month`. Subtract the previous estimate from the current estimate to get movement. Subtract each report month from its own estimate to get remaining wait. Here **movement is zero** even though the upper band and the recorded activity changed. The report supplies the band when available. The server neither constructs one nor infers causes from the counts.
