import { z } from 'zod'
import { basis, count, fallback, identifier, month, reasons, requestComparison, resolved, timing } from './endpoint.ts'

const source = 'Synthetic fixtures for Japan Visa Predictions'
const group = z.strictObject({
  bureau: z.literal('Tokyo'),
  category: z.literal('permanent-residence'),
  submitted: month,
  timing,
})

export const inputSchema = z.strictObject({
  bureau: z.string(),
  category: z.string(),
  submitted: z.string().optional(),
  timing: z.string().optional(),
  report: z.string().optional(),
  basis: basis.optional(),
})

const snapshot = z.strictObject({
  group,
  report: month,
  status: z.literal('forecast'),
  completionMonth: month,
  observed: z.strictObject({
    scope: z.literal('bureau_application_type'), received: count, completed: count, pending: count,
  }),
  method: z.strictObject({ id: z.literal('M7'), version: identifier }),
  provenance: z.strictObject({
    kind: z.literal('synthetic'),
    basis: resolved,
    reference: identifier,
    datasetRevision: identifier,
    releaseId: identifier.nullable(),
    releaseRevision: identifier.nullable(),
    generatedAt: z.string(),
    publishedAt: z.string().nullable(),
  }),
  releaseStatus: z.literal('complete').nullable(),
  band: z.strictObject({ p20: month.nullable(), p80: month.nullable() }).optional(),
})

const identity = { group, timingDefaulted: z.boolean(), requestedBasis: basis }
const cutoffs = { previousReport: month, currentReport: month }
const errors = {
  unsupported_input: 'Use Tokyo permanent residence, early, mid or late timing and valid YYYY-MM dates. ' +
    'A selected report must be at or after submission.',
  provider_error: 'The comparison request failed.',
  invalid_response: 'The comparison evidence failed validation.',
}

export const outputSchema = z.strictObject({
  source: z.literal(source),
  outcome: z.discriminatedUnion('status', [
    z.strictObject({
      status: z.literal('compared'),
      ...identity, ...cutoffs,
      resolvedBasis: resolved,
      fallbackReason: fallback.nullable(),
      previous: snapshot,
      current: snapshot,
      changeMonths: z.int(),
      direction: z.enum(['earlier', 'unchanged', 'later']),
      previousRemainingMonths: count,
      currentRemainingMonths: count,
      message: z.string(),
    }),
    z.strictObject({
      status: z.literal('unavailable'),
      ...z.object({ ...identity, ...cutoffs }).partial().shape,
      reason: z.enum([...Object.keys(reasons), ...Object.keys(errors)]),
      affectedReport: month.optional(),
      clearanceMonth: month.optional(),
      message: z.string(),
    }),
    z.strictObject({
      status: z.literal('clarification'),
      reason: z.literal('submission_required'),
      message: z.string(),
    }),
  ]),
})

function result(outcome) {
  return outputSchema.parse({ source, outcome })
}

function failure(reason, context = {}) {
  return result({ ...context, status: 'unavailable', reason, message: errors[reason] })
}

function toSnapshot(side, group) {
  const { scope, received, processed, pending } = side.observed
  return {
    group, report: side.reporting_month, status: side.status,
    completionMonth: side.p50_month,
    observed: { scope, received, completed: processed, pending },
    method: { id: side.method_id, version: side.model_version },
    provenance: {
      kind: side.source, basis: side.provenance,
      reference: side.release_id ?? side.dataset_revision,
      datasetRevision: side.dataset_revision, releaseId: side.release_id,
      releaseRevision: side.release_revision, generatedAt: side.generated_at, publishedAt: side.published_at,
    },
    releaseStatus: side.release_status,
    ...(side.p20_month || side.p80_month ? { band: { p20: side.p20_month, p80: side.p80_month } } : {}),
  }
}

export async function compare(input: unknown, fetchResponse) {
  const parsed = inputSchema.safeParse(input)
  if (!parsed.success) return failure('unsupported_input')
  const { bureau, category, timing, submitted, report, basis = 'auto' } = parsed.data
  const submission = submitted?.trim()
  const monthName = /^(jan(uary)?|feb(ruary)?|mar(ch)?|apr(il)?|may|jun(e)?|jul(y)?|aug(ust)?|sep(t|tember)?|oct(ober)?|nov(ember)?|dec(ember)?)\.?$/i
  if (!submission || /^[0-9]{1,2}$/.test(submission) || monthName.test(submission)) {
    return result({
      status: 'clarification',
      reason: 'submission_required',
      message: 'What year and month did the group submit its application? Use YYYY-MM.',
    })
  }

  const requested = group.safeParse({ bureau, category, submitted, timing: timing ?? 'mid' })
  if (!requested.success || (report !== undefined &&
      (!month.safeParse(report).success || report === '0001-01' || report < submitted))) {
    return failure('unsupported_input')
  }

  const identity = { group: requested.data, timingDefaulted: timing === undefined, requestedBasis: basis }
  const answer = await requestComparison({ submitted, timing, report, basis }, fetchResponse)
  if (answer.error) return failure(answer.error, { ...identity, currentReport: report })

  const context = {
    ...identity,
    previousReport: answer.previous_reporting_month,
    currentReport: answer.current_reporting_month,
  }
  if (answer.status === 'unavailable') {
    const { reporting_month: affectedReport, clearance_month: clearanceMonth } = answer.reason_params
    return result({
      ...context, status: 'unavailable', reason: answer.reason_code, affectedReport, clearanceMonth,
      message: reasons[answer.reason_code],
    })
  }

  const previous = toSnapshot(answer.previous, requested.data)
  const current = toSnapshot(answer.current, requested.data)
  return result({
    ...context, status: 'compared', previous, current,
    resolvedBasis: answer.resolved_basis, fallbackReason: answer.fallback_reason,
    changeMonths: answer.change_months, direction: answer.direction,
    previousRemainingMonths: answer.previous.remaining_months,
    currentRemainingMonths: answer.current.remaining_months,
    message: answer.change_months === 0
      ? 'The estimated completion month stayed at ' + current.completionMonth + '.'
      : 'The estimated completion month moved from ' + previous.completionMonth + ' to ' + current.completionMonth + '.',
  })
}
