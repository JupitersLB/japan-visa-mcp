import { z } from 'zod'
import type { ApiSide } from './api-response.ts'
import {
  basis, count, direction, evidenceProblem, fallbackReason, forecastStatus, identifier,
  limitations, localErrors, modelVersion, month, observationScope, reasons, releaseKind, resolvedBasis,
} from './fields.ts'
import type { Answer } from './provider.ts'
import { groupSchema, type Question } from './question.ts'

const offlineSource = 'Synthetic fixtures for Japan Visa Predictions'
const liveSource = 'Japan Visa Predictions (live)'

const snapshot = z.strictObject({
  group: groupSchema,
  report: month,
  status: forecastStatus,
  completionMonth: month.nullable(),
  reason: evidenceProblem.nullable(),
  remainingMonths: count.nullable(),
  observed: z.strictObject({
    scope: observationScope, received: count, completed: count, pending: count,
  }).nullable(),
  method: z.strictObject({ id: z.literal('M7'), version: modelVersion, signature: identifier }),
  provenance: z.strictObject({
    kind: z.enum(['synthetic', 'live']),
    basis: resolvedBasis,
    reference: identifier,
    datasetRevision: identifier,
    buildId: identifier,
    releaseId: identifier.nullable(),
    releaseRevision: z.int().positive().nullable(),
    releaseKind: releaseKind.nullable(),
    supersedes: identifier.nullable(),
    generatedAt: z.string(),
    publishedAt: z.string().nullable(),
  }),
  band: z.strictObject({ p20: month.nullable(), p80: month.nullable() }).optional(),
})

const evidence = {
  group: groupSchema, timingDefaulted: z.boolean(), requestedBasis: basis,
  previousReport: month, currentReport: month,
  resolvedBasis: resolvedBasis.nullable(), fallbackReason: fallbackReason.nullable(),
  previous: snapshot, current: snapshot, limitations,
}

export const outputSchema = z.strictObject({
  source: z.enum([offlineSource, liveSource]),
  outcome: z.discriminatedUnion('status', [
    z.strictObject({
      status: z.literal('compared'),
      ...evidence,
      resolvedBasis,
      changeMonths: z.int(),
      direction,
      previousRemainingMonths: count,
      currentRemainingMonths: count,
      message: z.string(),
    }),
    z.strictObject({
      status: z.literal('unavailable'),
      ...z.object(evidence).partial().shape,
      reason: z.enum([...Object.keys(reasons), ...Object.keys(localErrors)]),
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

export type ToolResult = z.infer<typeof outputSchema>
export type Outcome = ToolResult['outcome']
type Snapshot = z.infer<typeof snapshot>

function toSnapshot(side: ApiSide, group: Question['group'], live: boolean): Snapshot {
  const provenance = side.provenance
  const counts = side.observed
  return {
    group, report: side.reporting_month, status: side.status,
    completionMonth: side.p50_month, remainingMonths: side.remaining_months, reason: side.reason,
    observed: counts && {
      scope: counts.scope, received: counts.received, completed: counts.processed, pending: counts.pending,
    },
    method: { id: 'M7', version: provenance.model_version, signature: provenance.model_signature },
    provenance: {
      kind: live ? 'live' : 'synthetic', basis: provenance.source,
      reference: provenance.release_id ?? provenance.dataset_revision,
      datasetRevision: provenance.dataset_revision, buildId: provenance.build_id,
      releaseId: provenance.release_id, releaseRevision: provenance.release_revision,
      releaseKind: provenance.release_kind, supersedes: provenance.supersedes,
      generatedAt: provenance.generated_at, publishedAt: provenance.published_at,
    },
    ...(side.p20_month || side.p80_month ? { band: { p20: side.p20_month, p80: side.p80_month } } : {}),
  }
}

export function toolResult(outcome: Outcome, live: boolean): ToolResult {
  return outputSchema.parse({ source: live ? liveSource : offlineSource, outcome })
}

export function localOutcome(
  reason: keyof typeof localErrors | 'submission_required',
  context?: Omit<Question, 'report'> & { currentReport?: string },
): Outcome {
  if (reason === 'submission_required') {
    return {
      status: 'clarification',
      reason,
      message: 'What year and month did the group submit its application? Use YYYY-MM.',
    }
  }
  return { ...context, status: 'unavailable', reason, message: localErrors[reason] }
}

export function toOutcome(question: Question, answer: Answer, live: boolean): Outcome {
  const { report, ...identity } = question
  if ('error' in answer) return localOutcome(answer.error, { ...identity, currentReport: report })

  const context = {
    ...identity,
    previousReport: answer.previous_reporting_month,
    currentReport: answer.current_reporting_month,
    resolvedBasis: answer.resolved_basis,
    fallbackReason: answer.fallback_reason,
    limitations: answer.limitations,
    ...(answer.previous && answer.current ? {
      previous: toSnapshot(answer.previous, identity.group, live),
      current: toSnapshot(answer.current, identity.group, live),
    } : {}),
  }
  if (answer.status === 'unavailable') {
    const affectedReport = answer.reason_params.reporting_month
    const affected = affectedReport === context.previousReport ? context.previous : context.current
    return {
      ...context, status: 'unavailable', reason: answer.reason, affectedReport,
      ...(affected?.status === 'cleared' && affected.completionMonth
        ? { clearanceMonth: affected.completionMonth } : {}),
      message: reasons[answer.reason],
    }
  }

  const { previous, current } = context
  if (previous?.remainingMonths == null || current?.remainingMonths == null) {
    return localOutcome('invalid_response')
  }
  return {
    ...context, status: 'compared', previous, current, resolvedBasis: answer.resolved_basis,
    changeMonths: answer.change_months, direction: answer.direction,
    previousRemainingMonths: previous.remainingMonths, currentRemainingMonths: current.remainingMonths,
    message: answer.change_months === 0
      ? `The estimated completion month stayed at ${current.completionMonth}.`
      : `The estimated completion month moved from ${previous.completionMonth} to ${current.completionMonth}.`,
  }
}
