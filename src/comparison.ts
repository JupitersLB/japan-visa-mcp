import { z } from 'zod'
import { basis, count, evidenceProblem, fallback, identifier, limitations, month, reasons, requestComparison, resolved, timing } from './endpoint.ts'

const offlineSource = 'Synthetic fixtures for Japan Visa Predictions'
const liveSource = 'Japan Visa Predictions (live)'
export const bureaus = [
  'Chubu Airport', 'Fukuoka', 'Haneda Airport', 'Hiroshima', 'Kansai Airport', 'Kobe',
  'Nagoya', 'Naha', 'Narita Airport', 'Osaka', 'Sapporo', 'Sendai', 'Takamatsu',
  'Tokyo', 'Total', 'Yokohama',
]
export const categories = [
  'activities-outside-scope', 'extension', 'permanent-residence', 're-entry',
  'residence-status-acquisition', 'status-change',
]
const group = z.strictObject({
  bureau: z.enum(bureaus),
  category: z.enum(categories),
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
  status: z.enum(['projected', 'cleared', 'unavailable']),
  completionMonth: month.nullable(),
  reason: evidenceProblem.nullable(),
  remainingMonths: count.nullable(),
  observed: z.strictObject({
    scope: z.literal('location_application_type'), received: count, completed: count, pending: count,
  }).nullable(),
  method: z.strictObject({ id: z.literal('M7'), version: identifier, signature: identifier }),
  provenance: z.strictObject({
    kind: z.enum(['synthetic', 'live']),
    basis: resolved,
    reference: identifier,
    datasetRevision: identifier,
    buildId: identifier,
    releaseId: identifier.nullable(),
    releaseRevision: z.int().positive().nullable(),
    releaseKind: z.enum(['monthly', 'correction', 'model_revision']).nullable(),
    supersedes: identifier.nullable(),
    generatedAt: z.string(),
    publishedAt: z.string().nullable(),
  }),
  band: z.strictObject({ p20: month.nullable(), p80: month.nullable() }).optional(),
})

const evidence = {
  group, timingDefaulted: z.boolean(), requestedBasis: basis,
  previousReport: month, currentReport: month,
  resolvedBasis: resolved.nullable(), fallbackReason: fallback.nullable(),
  previous: snapshot, current: snapshot, limitations,
}
const errors = {
  unsupported_input: 'Check the bureau, category, submission timing and YYYY-MM dates. ' +
    'A selected report must be at or after submission.',
  provider_error: 'The comparison request failed.',
  invalid_response: 'The comparison evidence failed validation.',
}

export const outputSchema = z.strictObject({
  source: z.enum([offlineSource, liveSource]),
  outcome: z.discriminatedUnion('status', [
    z.strictObject({
      status: z.literal('compared'),
      ...evidence,
      resolvedBasis: resolved,
      changeMonths: z.int(),
      direction: z.enum(['earlier', 'unchanged', 'later']),
      previousRemainingMonths: count,
      currentRemainingMonths: count,
      message: z.string(),
    }),
    z.strictObject({
      status: z.literal('unavailable'),
      ...z.object(evidence).partial().shape,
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

function toSnapshot(side, group, live) {
  const p = side.provenance
  const counts = side.observed
  return {
    group, report: side.reporting_month, status: side.status,
    completionMonth: side.p50_month, remainingMonths: side.remaining_months, reason: side.reason,
    observed: counts && {
      scope: counts.scope, received: counts.received, completed: counts.processed, pending: counts.pending,
    },
    method: { id: 'M7', version: p.model_version, signature: p.model_signature },
    provenance: {
      kind: live ? 'live' : 'synthetic', basis: p.source,
      reference: p.release_id ?? p.dataset_revision,
      datasetRevision: p.dataset_revision, buildId: p.build_id,
      releaseId: p.release_id, releaseRevision: p.release_revision,
      releaseKind: p.release_kind, supersedes: p.supersedes,
      generatedAt: p.generated_at, publishedAt: p.published_at,
    },
    ...(side.p20_month || side.p80_month ? { band: { p20: side.p20_month, p80: side.p80_month } } : {}),
  }
}

function code(label: string) {
  return label.toLowerCase().replace(/[ -]/g, '_')
}

export async function compare(input: unknown, fetchResponse, { live = false } = {}) {
  const result = outcome => outputSchema.parse({ source: live ? liveSource : offlineSource, outcome })
  const failure = (reason, context = {}) => result({
    ...context, status: 'unavailable', reason, message: errors[reason],
  })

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

  // Only send known service identifiers, never free text from a question.
  const selected = {
    bureau: bureaus.find(value => code(value) === code(bureau)),
    category: categories.find(value => code(value) === code(category)),
    submitted, timing: timing ?? 'mid',
  }
  const requested = group.safeParse(selected)
  if (!requested.success || (!live && (selected.bureau !== 'Tokyo' || selected.category !== 'permanent-residence')) ||
      (report !== undefined && (!month.safeParse(report).success || report === '0001-01' || report < submitted))) {
    return failure('unsupported_input')
  }

  const identity = { group: requested.data, timingDefaulted: timing === undefined, requestedBasis: basis }
  const answer = await requestComparison({
    location: code(selected.bureau), application_type: code(selected.category),
    submitted, timing, report, basis, live,
  }, fetchResponse)
  if (answer.error) return failure(answer.error, { ...identity, currentReport: report })

  const context = {
    ...identity,
    previousReport: answer.previous_reporting_month,
    currentReport: answer.current_reporting_month,
    resolvedBasis: answer.resolved_basis,
    fallbackReason: answer.fallback_reason,
    limitations: answer.limitations,
    ...(answer.previous && answer.current ? {
      previous: toSnapshot(answer.previous, requested.data, live),
      current: toSnapshot(answer.current, requested.data, live),
    } : {}),
  }
  if (answer.status === 'unavailable') {
    const affectedReport = answer.reason_params.reporting_month
    const affected = affectedReport === context.previousReport ? context.previous : context.current
    return result({
      ...context, status: 'unavailable', reason: answer.reason, affectedReport,
      ...(affected?.status === 'cleared' ? { clearanceMonth: affected.completionMonth } : {}),
      message: reasons[answer.reason],
    })
  }

  const { previous, current } = context
  return result({
    ...context, status: 'compared', changeMonths: answer.change_months, direction: answer.direction,
    previousRemainingMonths: previous.remainingMonths, currentRemainingMonths: current.remainingMonths,
    message: answer.change_months === 0
      ? 'The estimated completion month stayed at ' + current.completionMonth + '.'
      : 'The estimated completion month moved from ' + previous.completionMonth + ' to ' + current.completionMonth + '.',
  })
}
