import { createHash } from 'node:crypto'
import { previousMonth } from '../comparison/calendar.ts'
import { defaultTiming, limitsFor } from '../comparison/fields.ts'
import { fixtureEndpoint } from '../predictions/client.ts'
import type { ApiGroup, ApiResponse, ApiSide } from '../predictions/response.ts'
import {
  type Forecast, type Pair, cleared, latestReport, observedByReport, otherPublishedBySubmission,
  publishedByReport, reconstructedByReport,
} from './fixtures.ts'

type Source = NonNullable<ApiResponse['resolved_basis']>
type Problem = Extract<ApiResponse, { status: 'unavailable' }>['reason']
type Fields = Partial<Omit<Forecast, 'report'>> & { reason?: ApiSide['reason'] }

const digest = (label: string) => createHash('sha256').update('offline example ' + label).digest('hex')

const encodeForecast = (group: ApiGroup, source: Source, fields: Fields & { report: string }): ApiSide => {
  const { report, median = null, wait = null, low = null, high = null, reason = null } = fields
  const observed = observedByReport[report]
  const replay = source === 'reconstructed'
  const [year, month] = report.split('-').map(Number)
  const issued = new Date(Date.UTC(year, month, 10)).toISOString().slice(0, 10)
  return {
    group, reporting_month: report,
    status: reason ? 'unavailable' : wait === 0 ? 'cleared' : 'projected',
    p20_month: low, p50_month: median, p80_month: high, remaining_months: wait, reason,
    observed: reason || !observed ? null : {
      scope: 'location_application_type', ...observed,
    },
    provenance: {
      method: 'M7_hybrid_ewma_elastic', metric: 'p50_month', model_version: 'example-1',
      model_signature: digest('model signature'), build_id: digest('build'),
      dataset_revision: digest(replay ? 'replay inputs' : 'release inputs ' + report),
      generated_at: replay ? '2026-03-15T09:00:00Z' : issued + 'T09:00:00Z',
      ...(replay ? {
        source, published_at: null, release_id: null, release_revision: null, release_kind: null,
      } : {
        source, published_at: issued + 'T10:00:00Z', release_id: digest('release ' + report),
        release_revision: 1, release_kind: 'monthly' as const,
      }),
      supersedes: null,
    },
  }
}

const evidence = (
  resolved_basis: Source | null = null, fallback_reason: ApiResponse['fallback_reason'] = null,
  previous: ApiSide | null = null, current: ApiSide | null = null,
) => {
  return { resolved_basis, fallback_reason, previous, current, limitations: limitsFor(resolved_basis) }
}

// Serve the example reports in memory using the same JSON contract as the website.
export const syntheticResponse = (request: Request): Response => {
  const { origin, pathname, searchParams: query } = new URL(request.url)
  if (request.method !== 'GET' || origin + pathname !== fixtureEndpoint) return new Response(null, { status: 404 })

  const report = query.get('reporting_month') ?? latestReport
  const prior = previousMonth(report)
  const basis = query.get('basis')
  const submitted = query.get('submitted_from')
  const timing = query.get('submission_timing') ?? defaultTiming
  if (!submitted || (timing !== 'early' && timing !== 'mid' && timing !== 'late')) {
    return new Response(null, { status: 400 })
  }
  const group: ApiGroup = {
    location: query.get('location') ?? '', application_type: query.get('application_type') ?? '',
    submitted_from: submitted, submission_timing: timing,
  }
  const common = {
    group, requested_basis: basis, timing_defaulted: !query.has('submission_timing'),
    previous_reporting_month: prior, current_reporting_month: report,
  }

  const unavailable = (reason: Problem, reporting_month = report, sides = evidence()) => {
    return Response.json({
      ...common, ...sides, status: 'unavailable', reason, reason_params: { reporting_month },
    })
  }

  const pair = (
    { before, after, changeMonths, direction }: Pair, source: Source,
    fallbackReason: ApiResponse['fallback_reason'] = null,
  ) => {
    const sides = evidence(
      source, fallbackReason, encodeForecast(group, source, before), encodeForecast(group, source, after),
    )
    return Response.json({ ...common, ...sides, status: 'compared', change_months: changeMonths, direction })
  }

  const unavailablePair = (reason: 'already_cleared' | 'incomplete_evidence') => {
    const fields = reason === 'already_cleared' ? cleared : { reason }
    const source = basis === 'reconstructed' ? 'reconstructed' : 'published'
    const before = encodeForecast(group, source, { report: prior, ...fields })
    const after = encodeForecast(group, source, { report, ...fields })
    return unavailable(reason, prior, evidence(source, null, before, after))
  }

  if (group.location !== 'tokyo' || group.application_type !== 'permanent_residence') {
    return unavailable('missing_current_report')
  }
  if (timing === 'late' && !query.has('reporting_month')) return unavailable('stale_evidence')
  if (submitted > prior) return unavailable('not_yet_submitted', prior)

  if (report === '2025-09') {
    if (submitted === '2025-04') return new Response(null, { status: 503 })
    if (submitted === '2025-03') return unavailablePair('incomplete_evidence')
    if (submitted === '2025-01') return unavailable('missing_previous_report', prior)
    if (submitted === '2024-12') return unavailablePair('already_cleared')
    if (timing === 'early' && basis !== 'reconstructed') return unavailable('incompatible_methods')
    if (timing !== 'mid') return unavailablePair('incomplete_evidence')
  }

  if (timing !== 'mid') return unavailable('missing_current_report')

  const mainExample = submitted === '2025-02'
  if (mainExample && report === '2025-07') return unavailable('missing_previous_report', prior)

  const published = mainExample ? publishedByReport[report] : otherPublishedBySubmission[submitted]?.[report]
  if (published && basis !== 'reconstructed') return pair(published, 'published')

  const reconstructed = mainExample ? reconstructedByReport[report] : undefined
  if (reconstructed) {
    const reason = reconstructed.publishedProblem ?? 'missing_published_history'
    if (basis === 'published') return unavailable(reason, prior)
    return pair(reconstructed, 'reconstructed', basis === 'auto' ? reason : null)
  }
  return published ? unavailablePair('incomplete_evidence') : unavailable('missing_current_report')
}
