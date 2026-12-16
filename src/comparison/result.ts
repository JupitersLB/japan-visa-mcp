import { z } from 'zod'
import {
  basis, count, direction, evidenceProblem, fallbackReason, forecastStatus, identifier,
  limitations, localErrors, modelVersion, month, observationScope, reasons, releaseKind, resolvedBasis,
} from './fields.ts'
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
export type Snapshot = z.infer<typeof snapshot>

export const toolResult = (outcome: Outcome, live: boolean): ToolResult =>
  outputSchema.parse({ source: live ? liveSource : offlineSource, outcome })

export const localOutcome = (
  reason: keyof typeof localErrors | 'submission_required',
  question?: Question,
): Outcome => {
  if (reason === 'submission_required') {
    return {
      status: 'clarification',
      reason,
      message: 'What year and month did the group submit its application? Use YYYY-MM.',
    }
  }
  const failure = { status: 'unavailable' as const, reason, message: localErrors[reason] }
  if (!question) return failure
  const { group, timingDefaulted, requestedBasis, report } = question
  return { group, timingDefaulted, requestedBasis, currentReport: report, ...failure }
}
