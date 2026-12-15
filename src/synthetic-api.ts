import { createHash } from 'node:crypto'

// Invented fixture responses in the same format as the comparison endpoint.
const latest = '2026-02'
const counts = {
  '2024-12': [62, 71, 321],
  '2025-01': [69, 74, 316],
  '2025-07': [73, 58, 438],
  '2025-08': [81, 57, 462],
  '2025-09': [77, 82, 457],
  '2025-10': [71, 91, 437],
  '2025-11': [78, 90, 425],
  '2025-12': [79, 81, 423],
  '2026-01': [81, 82, 422],
  '2026-02': [80, 87, 415],
}

const july = ['2025-07', '2025-10', 3, '2025-09', '2025-12']
const august = ['2025-08', '2025-11', 3, '2025-10', '2026-01']
const september = ['2025-09', '2025-11', 2, '2025-10', '2025-12']
const decemberReplay = ['2025-12', '2026-03', 3, '2026-02', '2026-04']
const januaryReplay = ['2026-01', '2026-04', 3, '2026-03', '2026-06']

const published = {
  '2025-08': [july, august, 1, 'later'],
  '2025-09': [august, september, 0, 'unchanged'],
  '2025-10': [september, ['2025-10', '2025-11', 1, '2025-10', '2025-12'], 0, 'unchanged'],
  '2026-02': [
    ['2026-01', '2026-05', 4, '2026-03', '2026-06'],
    ['2026-02', '2026-04', 2, '2026-03', '2026-05'], -1, 'earlier',
  ],
}

const reconstructed = {
  '2025-09': [august, september, 0, 'unchanged'],
  '2025-12': [['2025-11', '2026-03', 4], decemberReplay, 0, 'unchanged'],
  '2026-01': [decemberReplay, januaryReplay, 1, 'later'],
  '2026-02': [januaryReplay, ['2026-02', '2026-04', 2, '2026-03', '2026-05'], 0, 'unchanged'],
}

const earlier = [
  ['2025-09', '2025-12', 3, '2025-11', '2026-01'],
  ['2025-10', '2025-11', 1, '2025-10', '2025-12'], -1, 'earlier',
]
const rollover = [
  ['2024-12', '2025-01', 1],
  ['2025-01', '2025-03', 2, '2025-02', '2025-04'], 2, 'later',
]

function previousMonth(value: string) {
  const [year, month] = value.split('-').map(Number)
  return String(month === 1 ? year - 1 : year).padStart(4, '0') + '-' +
    String(month === 1 ? 12 : month - 1).padStart(2, '0')
}

function digest(label: string) {
  return createHash('sha256').update('offline example ' + label).digest('hex')
}

function forecast(group, source, [report, median, wait, low = null, high = null], reason = null) {
  const observed = counts[report]
  const replay = source === 'reconstructed'
  const [year, month] = report.split('-').map(Number)
  const issued = new Date(Date.UTC(year, month, 10)).toISOString().slice(0, 10)
  return {
    group, reporting_month: report,
    status: reason ? 'unavailable' : wait === 0 ? 'cleared' : 'projected',
    p20_month: low, p50_month: median, p80_month: high, remaining_months: wait, reason,
    observed: reason || !observed ? null : {
      scope: 'location_application_type', received: observed[0], processed: observed[1], pending: observed[2],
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

  const report = query.get('reporting_month') ?? latest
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

  function pair([before, after, change_months, direction], source, fallbackReason = null) {
    const sides = evidence(source, fallbackReason, forecast(group, source, before), forecast(group, source, after))
    return Response.json({ ...common, ...sides, status: 'compared', change_months, direction })
  }

  function incomplete() {
    const source = basis === 'reconstructed' ? 'reconstructed' : 'published'
    const before = forecast(group, source, [prior, null, null], 'incomplete_evidence')
    const after = forecast(group, source, [report, null, null], 'incomplete_evidence')
    return unavailable('incomplete_evidence', prior, evidence(source, null, before, after))
  }

  if (group.location !== 'tokyo' || group.application_type !== 'permanent_residence') {
    return unavailable('missing_current_report')
  }
  if (timing === 'late' && !query.has('reporting_month')) return unavailable('stale_evidence')
  if (submitted > prior) return unavailable('not_yet_submitted', prior)

  if (report === '2025-09') {
    if (submitted === '2025-04') return new Response(null, { status: 503 })
    if (submitted === '2025-03') return incomplete()
    if (submitted === '2025-01') return unavailable('missing_previous_report', prior)
    if (submitted === '2024-12') {
      const source = basis === 'reconstructed' ? 'reconstructed' : 'published'
      const before = forecast(group, source, [prior, '2025-08', 0])
      const after = forecast(group, source, [report, '2025-08', 0])
      return unavailable('already_cleared', prior, evidence(source, null, before, after))
    }
    if (timing === 'early' && basis !== 'reconstructed') return unavailable('incompatible_methods')
    if (timing !== 'mid') return incomplete()
  }

  if (report === '2025-01' && submitted === '2024-02' && timing === 'mid') {
    return basis === 'reconstructed' ? incomplete() : pair(rollover, 'published')
  }
  if (report === '2025-10' && submitted === '2025-05' && timing === 'mid') {
    return basis === 'reconstructed' ? incomplete() : pair(earlier, 'published')
  }
  if (submitted !== '2025-02' || timing !== 'mid') return unavailable('missing_current_report')
  if (report === '2025-07') return unavailable('missing_previous_report', prior)
  if (basis !== 'reconstructed' && published[report]) return pair(published[report], 'published')
  if (reconstructed[report]) {
    const reason = report === '2026-01' ? 'incompatible_model_versions' : 'missing_published_history'
    if (basis === 'published') return unavailable(reason, prior)
    return pair(reconstructed[report], 'reconstructed', basis === 'auto' ? reason : null)
  }
  return published[report] ? incomplete() : unavailable('missing_current_report')
}
