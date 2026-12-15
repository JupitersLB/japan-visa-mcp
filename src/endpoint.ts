import { z } from 'zod'

export const liveEndpoint = 'https://www.jpvisapredict.com/api/predictions/compare'
const fixtureEndpoint = 'https://synthetic.invalid/predictions/compare'

export const month = z.string().length(7).regex(/^(?!0000)[0-9]{4}-(?:0[1-9]|1[0-2])$/)
export const timing = z.enum(['early', 'mid', 'late'])
export const basis = z.enum(['auto', 'published', 'reconstructed'])
export const resolved = z.enum(['published', 'reconstructed'])
export const fallback = z.enum(['missing_published_history', 'incompatible_model_versions'])
export const count = z.int().nonnegative()
export const identifier = z.string().regex(/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,63}$/)

const timestamp = z.iso.datetime({ offset: true }).refine(value => !/^0000|\.\d{7}/.test(value))
const digest = z.string().length(64).regex(/^[0-9a-f]+$/)
const group = z.strictObject({
  location: z.string().min(1),
  application_type: z.string().min(1),
  submitted_from: month,
  submission_timing: timing,
})

export const evidenceProblem = z.enum([
  'not_yet_submitted', 'missing_submission_month', 'incomplete_evidence',
  'contradictory_evidence', 'duplicate_observation', 'unavailable_p50',
])

export const reasons = {
  missing_previous_report: 'The previous report is unavailable.',
  missing_current_report: 'The requested report is unavailable.',
  stale_evidence: 'The latest report is outside the eligible reporting window.',
  not_yet_submitted: 'The group had not yet submitted at this cutoff.',
  missing_submission_month: 'The submission month is missing from the evidence.',
  incomplete_evidence: 'The evidence is incomplete.',
  contradictory_evidence: 'The observed counts are inconsistent.',
  duplicate_observation: 'The evidence includes a duplicate observation.',
  unavailable_p50: 'There is no usable median completion estimate.',
  already_cleared: 'The modelled group queue had already cleared.',
  group_mismatch: 'The estimates describe different groups.',
  timing_mismatch: 'The estimates use different submission timings.',
  incompatible_methods: 'The estimation methods are incompatible.',
  incompatible_model_versions: 'The model versions are incompatible.',
  missing_published_history: 'A published estimate is missing.',
  unverified_provenance: 'The source of the estimate could not be verified.',
}

const provenance = z.strictObject({
  source: resolved,
  dataset_revision: digest,
  method: z.literal('M7_hybrid_ewma_elastic'),
  metric: z.literal('p50_month'),
  model_version: identifier,
  model_signature: digest,
  build_id: digest,
  generated_at: timestamp,
  published_at: timestamp.nullable(),
  release_id: digest.nullable(),
  release_revision: z.int().positive().nullable(),
  release_kind: z.enum(['monthly', 'correction', 'model_revision']).nullable(),
  supersedes: digest.nullable(),
})

const side = z.strictObject({
  group,
  reporting_month: month,
  status: z.enum(['projected', 'cleared', 'unavailable']),
  p20_month: month.nullable(),
  p50_month: month.nullable(),
  p80_month: month.nullable(),
  reason: evidenceProblem.nullable(),
  remaining_months: count.nullable(),
  observed: z.strictObject({
    scope: z.literal('location_application_type'),
    received: count, processed: count, pending: count,
  }).nullable(),
  provenance,
})

export const limitations = z.array(z.enum(['group_estimate_only', 'reconstruction_only', 'historical_corrections_possible']))

const common = {
  group,
  timing_defaulted: z.boolean(),
  requested_basis: basis,
  previous_reporting_month: month,
  current_reporting_month: month,
  fallback_reason: fallback.nullable(),
  limitations,
}

const response = z.discriminatedUnion('status', [
  z.strictObject({
    ...common,
    status: z.literal('compared'),
    resolved_basis: resolved,
    previous: side,
    current: side,
    change_months: z.int(),
    direction: z.enum(['earlier', 'unchanged', 'later']),
  }),
  z.strictObject({
    ...common,
    status: z.literal('unavailable'),
    resolved_basis: resolved.nullable(),
    reason: z.enum(Object.keys(reasons)),
    reason_params: z.strictObject({ reporting_month: month }),
    previous: side.nullable(),
    current: side.nullable(),
  }),
])

function monthIndex(value: string) {
  const [year, number] = value.split('-').map(Number)
  return year * 12 + number
}

function matchesGroup(actual: z.infer<typeof group>, expected: z.infer<typeof group>) {
  return Object.keys(expected).every(key => actual[key] === expected[key])
}

function afterCutoff(value: string, report: string) {
  // A Japan reporting month closes at 15:00 UTC on its last day.
  const start = new Date(report + '-01T00:00:00Z')
  const next = start.setUTCMonth(start.getUTCMonth() + 1)
  return Date.parse(value) >= next - 9 * 60 * 60 * 1000
}

function compareInstants(a: string, b: string) {
  const fraction = value => Number(/\.([0-9]+)(?:Z|[+-])/.exec(value)?.[1]?.padEnd(6, '0') ?? 0) / 10 ** 6
  // The backend serialises up to six fractional digits. Retain its precision
  // when comparing two instants in the same millisecond.
  return Date.parse(a) - Date.parse(b) || fraction(a) - fraction(b)
}

function validProvenance(value: z.infer<typeof provenance>, report: string, body: z.infer<typeof response>) {
  if (value.source !== body.resolved_basis) return false
  if (value.source === 'reconstructed') {
    return afterCutoff(value.generated_at, body.current_reporting_month) &&
      value.published_at === null && value.release_id === null &&
      value.release_revision === null && value.release_kind === null && value.supersedes === null
  }
  return afterCutoff(value.generated_at, report) &&
    value.published_at !== null && compareInstants(value.generated_at, value.published_at) <= 0 &&
    value.release_id !== null && value.release_revision !== null &&
    (value.release_revision === 1
      ? value.release_kind === 'monthly' && value.supersedes === null
      : (value.release_kind === 'correction' || value.release_kind === 'model_revision') &&
        value.supersedes !== null && value.supersedes !== value.release_id)
}

function validSide(value: z.infer<typeof side>, report: string, body: z.infer<typeof response>) {
  if (!matchesGroup(value.group, body.group) || value.reporting_month !== report ||
      body.group.submitted_from > report || !validProvenance(value.provenance, report, body)) return false

  const { p20_month: low, p50_month: median, p80_month: high } = value
  const band = [low, median, high].filter(value => value !== null)
  if (band.some((value, i) => value < body.group.submitted_from || (i > 0 && value < band[i - 1]))) return false

  if (value.status === 'unavailable') {
    return median === null && value.remaining_months === null &&
      value.reason !== null && value.reason !== 'not_yet_submitted'
  }
  if (median === null || value.reason !== null || value.observed === null) return false

  const wait = monthIndex(median) - monthIndex(report)
  return value.remaining_months === Math.max(0, wait) &&
    value.status === (wait <= 0 ? 'cleared' : 'projected')
}

function compatiblePair(previous, current) {
  const a = previous.provenance
  const b = current.provenance
  if (a.model_version !== b.model_version || a.model_signature !== b.model_signature) return false
  if (a.source === 'published') {
    return a.release_id !== b.release_id && a.supersedes !== b.release_id && b.supersedes !== a.release_id
  }
  return a.dataset_revision === b.dataset_revision && a.build_id === b.build_id &&
    compareInstants(a.generated_at, b.generated_at) === 0
}

function validBasis(body: z.infer<typeof response>) {
  const { requested_basis: requested, resolved_basis: selected, fallback_reason: reason, limitations } = body
  if (selected !== null && requested !== 'auto' && requested !== selected) return false
  if ((requested === 'auto' && selected === 'reconstructed') !== (reason !== null)) return false
  return limitations.length === (selected === 'reconstructed' ? 3 : 1) &&
    new Set(limitations).size === limitations.length && limitations.includes('group_estimate_only')
}

function eligibleLatest(report: string) {
  const jst = new Date(Date.now() + 9 * 60 * 60 * 1000).toISOString().slice(0, 7)
  const lag = monthIndex(jst) - monthIndex(report)
  return lag >= 0 && lag <= 3
}

function unavailableWithoutSides(body, input) {
  const { previous_reporting_month: prior, current_reporting_month: report, reason } = body
  const affected = body.reason_params.reporting_month
  if (body.previous !== null || body.current !== null) return false
  switch (reason) {
    case 'missing_previous_report':
      return affected === prior
    case 'missing_current_report':
      return affected === report
    case 'stale_evidence':
      return input.report === undefined && affected === report
    case 'not_yet_submitted':
      return affected === prior && body.group.submitted_from > prior
    case 'missing_published_history':
    case 'incompatible_model_versions':
      return body.requested_basis === 'published'
    case 'group_mismatch':
    case 'timing_mismatch':
    case 'incompatible_methods':
    case 'unverified_provenance':
      return true
    default:
      return false
  }
}

function consistent(body, expected, input) {
  const { previous_reporting_month: prior, current_reporting_month: report } = body
  if (!matchesGroup(body.group, expected) || body.requested_basis !== input.basis ||
      body.timing_defaulted !== (input.timing === undefined) ||
      (input.report !== undefined && input.report !== report) ||
      monthIndex(report) - monthIndex(prior) !== 1 || !validBasis(body)) return false

  if (input.live && input.report === undefined) {
    const stale = body.status === 'unavailable' && body.reason === 'stale_evidence'
    if (stale !== !eligibleLatest(report)) return false
  }

  const { previous, current } = body
  if (body.status === 'unavailable') {
    const affected = body.reason_params.reporting_month
    if (affected !== prior && affected !== report) return false
    if (body.resolved_basis === null) return unavailableWithoutSides(body, input)
  }

  if (previous === null || current === null || !validSide(previous, prior, body) ||
      !validSide(current, report, body) || !compatiblePair(previous, current)) return false

  const unavailableSide = [previous, current].find(value => value.status !== 'projected')
  if (body.status === 'unavailable') {
    return unavailableSide !== undefined &&
      body.reason_params.reporting_month === unavailableSide.reporting_month &&
      body.reason === (unavailableSide.status === 'cleared' ? 'already_cleared' : unavailableSide.reason)
  }
  if (unavailableSide !== undefined) return false

  const change = monthIndex(current.p50_month) - monthIndex(previous.p50_month)
  return body.change_months === change &&
    body.direction === (change < 0 ? 'earlier' : change > 0 ? 'later' : 'unchanged')
}

// The transport is injected. The request can select only one of these two origins.
export async function requestComparison(input, fetchResponse) {
  const expected = {
    location: input.location ?? 'tokyo',
    application_type: input.application_type ?? 'permanent_residence',
    submitted_from: input.submitted,
    submission_timing: input.timing ?? 'mid',
  }
  const url = new URL(input.live ? liveEndpoint : fixtureEndpoint)
  url.search = new URLSearchParams({ ...expected, basis: input.basis })
  if (input.timing === undefined) url.searchParams.delete('submission_timing')
  if (input.report !== undefined) url.searchParams.set('reporting_month', input.report)

  let reply
  try {
    reply = await fetchResponse(new Request(url, { redirect: 'error', credentials: 'omit' }))
    if (reply.status !== 200 || reply.redirected) return { error: 'provider_error' }
  } catch {
    return { error: 'provider_error' }
  }
  try {
    const body = await reply.json()
    const parsed = response.safeParse(body)
    if (parsed.success && consistent(parsed.data, expected, input)) return body
  } catch {
    // Neither decoder errors nor upstream content belong in the tool's answer.
  }
  return { error: 'invalid_response' }
}
