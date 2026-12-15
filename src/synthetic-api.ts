import { createHash } from 'node:crypto'

import {
  cleared, latestReport, observedByReport, otherPublishedBySubmission,
  publishedByReport, reconstructedByReport,
} from './fixtures.ts'

function previousMonth(value: string) {
  const [year, month] = value.split('-').map(Number)
  return String(month === 1 ? year - 1 : year).padStart(4, '0') + '-' +
    String(month === 1 ? 12 : month - 1).padStart(2, '0')
}

function digest(label: string) {
  return createHash('sha256').update('offline example ' + label).digest('hex')
}

function forecast(group, source, { report, median = null, wait = null, low = null, high = null, reason = null }) {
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
      source, method: 'M7_hybrid_ewma_elastic', metric: 'p50_month', model_version: 'example-1',
      model_signature: digest('model signature'), build_id: digest('build'),
      dataset_revision: digest(replay ? 'replay inputs' : 'release inputs ' + report),
      generated_at: replay ? '2026-03-15T09:00:00Z' : issued + 'T09:00:00Z',
      published_at: replay ? null : issued + 'T10:00:00Z',
      release_id: replay ? null : digest('release ' + report),
      release_revision: replay ? null : 1,
      release_kind: replay ? null : 'monthly',
      supersedes: null,
    },
  }
}

export async function syntheticResponse(request: Request) {
  const { origin, pathname, searchParams: query } = new URL(request.url)
  if (request.method !== 'GET' || origin !== 'https://synthetic.invalid' ||
      pathname !== '/predictions/compare') return new Response(null, { status: 404 })

  const report = query.get('reporting_month') ?? latestReport
  const prior = previousMonth(report)
  const basis = query.get('basis')
  const submitted = query.get('submitted_from')
  const timing = query.get('submission_timing') ?? 'mid'
  const group = {
    location: query.get('location'), application_type: query.get('application_type'),
    submitted_from: submitted, submission_timing: timing,
  }
  const common = {
    group, requested_basis: basis, timing_defaulted: !query.has('submission_timing'),
    previous_reporting_month: prior, current_reporting_month: report,
  }

  function evidence(resolved_basis = null, fallback_reason = null, previous = null, current = null) {
    const limitations = ['group_estimate_only']
    if (resolved_basis === 'reconstructed') {
      limitations.push('reconstruction_only', 'historical_corrections_possible')
    }
    return { resolved_basis, fallback_reason, previous, current, limitations }
  }

  function unavailable(reason, reporting_month = report, sides = evidence()) {
    return Response.json({
      ...common, ...sides, status: 'unavailable', reason, reason_params: { reporting_month },
    })
  }

  function pair({ before, after, changeMonths, direction }, source, fallbackReason = null) {
    const sides = evidence(source, fallbackReason, forecast(group, source, before), forecast(group, source, after))
    return Response.json({ ...common, ...sides, status: 'compared', change_months: changeMonths, direction })
  }

  function unavailablePair(reason, fields = { reason }) {
    const source = basis === 'reconstructed' ? 'reconstructed' : 'published'
    const before = forecast(group, source, { report: prior, ...fields })
    const after = forecast(group, source, { report, ...fields })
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
    if (submitted === '2024-12') return unavailablePair('already_cleared', cleared)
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
