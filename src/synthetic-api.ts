// Invented endpoint responses. Each pair supplies its own dates, waits and movement.
// This module has no access to a network, historical forecasts or a prediction engine.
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
  '2025-10': [september, ['2025-10', '2025-10', 0, '2025-10', '2025-11'], -1, 'earlier'],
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
const rollover = [['2024-12', '2024-12', 0], ['2025-01', '2025-02', 1, '2025-01', '2025-03'], 2, 'later']

function previousMonth(value: string) {
  const [year, month] = value.split('-').map(Number)
  return String(month === 1 ? year - 1 : year).padStart(4, '0') + '-' +
    String(month === 1 ? 12 : month - 1).padStart(2, '0')
}

function forecast(group, provenance, [report, median, wait, low = null, high = null]) {
  const [received, processed, pending] = counts[report]
  const replay = provenance === 'reconstructed'
  const [year, month] = report.split('-').map(Number)
  const issued = new Date(Date.UTC(year, month, 10)).toISOString().slice(0, 10)
  return {
    group, reporting_month: report, status: 'forecast',
    p20_month: low, p50_month: median, p80_month: high, remaining_months: wait,
    observed: { scope: 'bureau_application_type', received, processed, pending },
    method_id: 'M7', model_version: 'example-1', source: 'synthetic', provenance,
    release_status: replay ? null : 'complete',
    release_id: replay ? null : 'example-' + report,
    release_revision: replay ? null : '1',
    dataset_revision: replay ? 'example-replay-3' : 'example-input-' + report,
    generated_at: replay ? '2026-03-15T09:00:00Z' : issued + 'T09:00:00Z',
    published_at: replay ? null : issued + 'T10:00:00Z',
  }
}

export async function syntheticResponse(request: Request) {
  const { pathname, searchParams: query } = new URL(request.url)
  if (request.method !== 'GET' || pathname !== '/predictions/compare') return new Response(null, { status: 404 })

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
  function unavailable(reason_code, reporting_month = report, params = {}) {
    return Response.json({
      ...common, status: 'unavailable', reason_code, reason_params: { reporting_month, ...params },
    })
  }
  function pair([before, after, change_months, direction], resolved_basis, fallback_reason = null) {
    return Response.json({
      ...common, status: 'compared', resolved_basis, fallback_reason,
      previous: forecast(group, resolved_basis, before),
      current: forecast(group, resolved_basis, after),
      change_months, direction,
    })
  }

  if (submitted > prior) return unavailable('group_not_submitted', prior)
  if (report === '2025-09') {
    if (submitted === '2025-04') return new Response(null, { status: 503 })
    if (submitted === '2025-03') return unavailable('partial_release', prior)
    if (submitted === '2025-01') return unavailable('missing_previous', prior)
    if (submitted === '2024-12') return unavailable('already_cleared', prior, { clearance_month: '2025-08' })
    if (timing === 'early') return unavailable('incompatible_method')
    if (timing === 'late') return unavailable('stale_report')
  }
  if (submitted === '2024-02' && report === '2025-01' && timing === 'mid') {
    return basis === 'reconstructed' ? unavailable('insufficient_history') : pair(rollover, 'published')
  }
  if (submitted !== '2025-02' || timing !== 'mid') return unavailable('missing_current')
  if (report === '2025-07') return unavailable('missing_previous', prior)
  if (basis !== 'reconstructed' && published[report]) return pair(published[report], 'published')
  if (reconstructed[report]) {
    const reason = report === '2026-01' ? 'incompatible_version' : 'missing_published_history'
    if (basis === 'published') return unavailable(reason, prior)
    return pair(reconstructed[report], 'reconstructed', basis === 'auto' ? reason : null)
  }
  return unavailable(published[report] ? 'insufficient_history' : 'missing_current')
}
