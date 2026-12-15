import { z } from 'zod'

// Provisional wire contract. Only the in-process synthetic transport is wired up.
export const month = z.string().length(7).regex(/^(?!0000)[0-9]{4}-(?:0[1-9]|1[0-2])$/)
export const timing = z.enum(['early', 'mid', 'late'])
export const basis = z.enum(['auto', 'published', 'reconstructed'])
export const resolved = z.enum(['published', 'reconstructed'])
export const fallback = z.enum(['missing_published_history', 'incompatible_version'])
export const count = z.int().nonnegative()
export const identifier = z.string().regex(/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,63}$/)
const timestamp = z.iso.datetime({ offset: true })
const group = z.strictObject({
  location: z.literal('tokyo'),
  application_type: z.literal('permanent_residence'),
  submitted_from: month,
  submission_timing: timing,
})

export const reasons = {
  missing_previous: 'The previous report is unavailable.',
  missing_current: 'The requested report is unavailable.',
  missing_published_history: 'A published estimate is missing.',
  group_not_submitted: 'The group had not yet submitted at this cutoff.',
  missing_submission_month: 'The submission month is missing from the evidence.',
  partial_release: 'The release is incomplete.',
  insufficient_history: 'There is too little history for a comparison.',
  stale_report: 'The release is marked stale.',
  incompatible_method: 'The estimation methods differ.',
  incompatible_version: 'The model versions differ.',
  already_cleared: 'The modelled group queue had already cleared.',
  unavailable_p50: 'There is no usable median completion estimate.',
  unverified_provenance: 'The source of the historical estimate could not be verified.',
}

const forecast = z.strictObject({
  group,
  reporting_month: month,
  status: z.literal('forecast'),
  p20_month: month.nullable(),
  p50_month: month,
  p80_month: month.nullable(),
  remaining_months: count,
  observed: z.strictObject({
    scope: z.literal('bureau_application_type'),
    received: count, processed: count, pending: count,
  }),
  method_id: z.literal('M7'),
  model_version: identifier,
  source: z.literal('synthetic'),
  provenance: resolved,
  release_status: z.literal('complete').nullable(),
  release_id: identifier.nullable(),
  release_revision: identifier.nullable(),
  dataset_revision: identifier,
  generated_at: timestamp,
  published_at: timestamp.nullable(),
})

const common = {
  group, timing_defaulted: z.boolean(), requested_basis: basis,
  previous_reporting_month: month, current_reporting_month: month,
}
const response = z.discriminatedUnion('status', [
  z.strictObject({
    ...common,
    status: z.literal('compared'),
    resolved_basis: resolved,
    fallback_reason: fallback.nullable(),
    previous: forecast, current: forecast,
    change_months: z.int(),
    direction: z.enum(['earlier', 'unchanged', 'later']),
  }),
  z.strictObject({
    ...common,
    status: z.literal('unavailable'),
    reason_code: z.enum(Object.keys(reasons)),
    reason_params: z.strictObject({ reporting_month: month, clearance_month: month.optional() }),
  }),
])

function index(value: string) {
  const [year, number] = value.split('-').map(Number)
  return year * 12 + number
}

function matchesGroup(actual: z.infer<typeof group>, expected: z.infer<typeof group>) {
  return Object.keys(expected).every(key => actual[key] === expected[key])
}

function afterCutoff(timestamp: string, report: string) {
  // Full-month statistics become eligible at midnight on the next month in Japan.
  const start = new Date(report + '-01T00:00:00Z')
  const next = start.setUTCMonth(start.getUTCMonth() + 1)
  return Date.parse(timestamp) >= next - 9 * 60 * 60 * 1000
}

function validForecast(side: z.infer<typeof forecast>, report: string, body: z.infer<typeof response>) {
  if (!matchesGroup(side.group, body.group) || side.reporting_month !== report ||
      side.provenance !== body.resolved_basis || body.group.submitted_from > report ||
      index(side.p50_month) - index(report) !== side.remaining_months) return false

  if (side.p20_month && (side.p20_month < body.group.submitted_from || side.p20_month > side.p50_month)) return false
  if (side.p80_month && side.p80_month < side.p50_month) return false

  if (side.provenance === 'reconstructed') {
    // Both sides use a single revision containing the later month's observations.
    return afterCutoff(side.generated_at, body.current_reporting_month) &&
      side.release_status === null && side.published_at === null &&
      side.release_id === null && side.release_revision === null
  }
  return afterCutoff(side.generated_at, report) &&
    side.release_status === 'complete' && side.release_id !== null &&
    side.release_revision !== null && side.published_at !== null &&
    Date.parse(side.generated_at) <= Date.parse(side.published_at)
}

function consistent(body, expected, input) {
  const { previous_reporting_month: prior, current_reporting_month: report } = body
  if (!matchesGroup(body.group, expected) || body.requested_basis !== input.basis ||
      body.timing_defaulted !== (input.timing === undefined) ||
      (input.report !== undefined && input.report !== report) || index(report) - index(prior) !== 1) return false

  if (body.status === 'unavailable') {
    const { reporting_month: affected, clearance_month: cleared } = body.reason_params
    if (affected !== prior && affected !== report) return false
    if (body.reason_code === 'group_not_submitted' && affected >= expected.submitted_from) return false
    if (body.reason_code === 'missing_previous' && affected !== prior) return false
    if (body.reason_code === 'missing_current' && affected !== report) return false
    return body.reason_code === 'already_cleared'
      ? cleared !== undefined && expected.submitted_from <= cleared && cleared <= affected
      : cleared === undefined
  }

  const { resolved_basis: selected, previous, current, fallback_reason: reason } = body
  if (input.basis !== 'auto' && input.basis !== selected) return false
  if ((input.basis === 'auto' && selected === 'reconstructed') !== (reason !== null)) return false
  if (!validForecast(previous, prior, body) || !validForecast(current, report, body) ||
      previous.model_version !== current.model_version) return false
  if (selected === 'reconstructed' && previous.dataset_revision !== current.dataset_revision) return false
  if (selected === 'published' && (previous.release_id === current.release_id ||
      Date.parse(previous.published_at) === Date.parse(current.published_at))) return false

  const change = index(current.p50_month) - index(previous.p50_month)
  return body.change_months === change &&
    body.direction === (change < 0 ? 'earlier' : change > 0 ? 'later' : 'unchanged')
}

// fetchResponse is mandatory. There is no default fetch or configurable live host.
export async function requestComparison(input, fetchResponse) {
  const expected = {
    location: 'tokyo', application_type: 'permanent_residence',
    submitted_from: input.submitted, submission_timing: input.timing ?? 'mid',
  }
  const url = new URL('https://synthetic.invalid/predictions/compare')
  url.search = new URLSearchParams({ ...expected, basis: input.basis })
  if (input.timing === undefined) url.searchParams.delete('submission_timing')
  if (input.report !== undefined) url.searchParams.set('reporting_month', input.report)

  let reply
  try {
    reply = await fetchResponse(new Request(url))
    if (reply.status !== 200) return { error: 'provider_error' }
  } catch {
    return { error: 'provider_error' }
  }
  try {
    const parsed = response.safeParse(await reply.json())
    if (parsed.success && consistent(parsed.data, expected, input)) return parsed.data
  } catch {
    // Neither decoder errors nor upstream content belong in the tool's answer.
  }
  return { error: 'invalid_response' }
}
