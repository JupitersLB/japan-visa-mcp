import { z } from 'zod'

// Shared vocabulary at both boundaries. The API and MCP define their own object shapes.
export const defaultTiming = 'mid'
export const defaultBasis = 'auto'
export const month = z.string().length(7).regex(/^(?!0000)[0-9]{4}-(?:0[1-9]|1[0-2])$/)
export const timing = z.enum(['early', 'mid', 'late'])
export const resolvedBasis = z.enum(['published', 'reconstructed'])
export const basis = z.enum([defaultBasis, ...resolvedBasis.options])
export const fallbackReason = z.enum(['missing_published_history', 'incompatible_model_versions'])
export const count = z.int().nonnegative()
export const identifier = z.string().regex(/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,63}$/)

// This field appears verbatim in the explanation. Accept version numbers and
// the fixed label used in examples, never arbitrary service-provided prose.
export const modelVersion = z.union([
  z.string().max(32).regex(/^v?[0-9]+(?:\.[0-9]+){0,3}$/),
  z.literal('example-1'),
])

export const forecastStatus = z.enum(['projected', 'cleared', 'unavailable'])
export const releaseKind = z.enum(['monthly', 'correction', 'model_revision'])
export const direction = z.enum(['earlier', 'unchanged', 'later'])
export const observationScope = z.literal('location_application_type')
const groupLimits = ['group_estimate_only']
const replayLimits = [...groupLimits, 'reconstruction_only', 'historical_corrections_possible']
export const limitations = z.array(z.enum(replayLimits))

export function limitsFor(source: z.infer<typeof resolvedBasis> | null) {
  return source === 'reconstructed' ? replayLimits : groupLimits
}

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

export const reasonCodes = Object.keys(reasons) as (keyof typeof reasons)[]

export const localErrors = {
  unsupported_input: 'Check the bureau, category, submission timing and YYYY-MM dates. ' +
    'A selected report must be at or after submission.',
  busy: 'Two live comparisons are already in progress. Try again when one finishes.',
  rate_limited: 'The live request limit has been reached. Try again in a minute.',
  provider_error: 'The comparison request failed.',
  invalid_response: 'The comparison evidence failed validation.',
}
