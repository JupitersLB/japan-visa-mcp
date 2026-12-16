import type { Provider } from '../comparison/compare.ts'
import { reasons } from '../comparison/fields.ts'
import type { Question } from '../comparison/question.ts'
import { localOutcome, type Outcome, type Snapshot } from '../comparison/result.ts'
import { readComparison, type Send } from './client.ts'
import { limitLiveReads } from './limits.ts'
import type { ApiResponse, ApiSide } from './response.ts'

interface Options {
  live?: boolean
  send: Send
  now?: () => number
  elapsed?: () => number
}

const toSnapshot = (side: ApiSide, group: Question['group'], live: boolean): Snapshot => {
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

const toOutcome = (question: Question, answer: ApiResponse, live: boolean): Outcome => {
  const context = {
    group: question.group,
    timingDefaulted: question.timingDefaulted,
    requestedBasis: question.requestedBasis,
    previousReport: answer.previous_reporting_month,
    currentReport: answer.current_reporting_month,
    resolvedBasis: answer.resolved_basis,
    fallbackReason: answer.fallback_reason,
    limitations: answer.limitations,
    ...(answer.previous && answer.current ? {
      previous: toSnapshot(answer.previous, question.group, live),
      current: toSnapshot(answer.current, question.group, live),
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

// Keep the service's wire format on this side of the provider boundary.
export const createProvider = ({ live = false, send, now = Date.now, elapsed }: Options): Provider => {
  const read = async (question: Question) => {
    const answer = await readComparison(question, { live, send, now })
    return 'error' in answer ? localOutcome(answer.error, question) : toOutcome(question, answer, live)
  }
  return { live, read: live ? limitLiveReads(read, elapsed) : read }
}
