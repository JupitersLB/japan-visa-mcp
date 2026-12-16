import { reasons } from '../comparison/fields.ts'
import type { Outcome, ToolResult } from '../comparison/result.ts'

type ReportOutcome = Exclude<Outcome, { status: 'clarification' }>

const explainBasis = (outcome: ReportOutcome) => {
  if (!outcome.resolvedBasis) return ''
  if (outcome.resolvedBasis === 'published') {
    return outcome.current?.provenance.kind === 'synthetic'
      ? 'Simulated published estimates. '
      : 'Both estimates come from published snapshots. '
  }
  const fallback = outcome.fallbackReason === 'incompatible_model_versions'
    ? 'The published model versions differ. '
    : outcome.fallbackReason ? reasons[outcome.fallbackReason] + ' ' : ''
  return fallback + 'Both estimates are reconstructed and may reflect later data corrections. '
}

export const describe = ({ source, outcome }: ToolResult) => {
  const { message } = outcome
  if (outcome.status === 'clarification' || !outcome.group) return `${source}. Group estimates only. ${message}`

  const { group, currentReport, previousReport } = outcome
  const timing = group.timing + (outcome.timingDefaulted ? ' by default' : '')
  const category = group.category.replaceAll('-', ' ')
  const heading = `${source}. ${group.bureau} ${category} group, ${group.submitted} (${timing}).`
  if (outcome.status === 'unavailable') {
    const reports = previousReport && currentReport ? `Reports ${previousReport} and ${currentReport}. ` : ''
    const cutoff = outcome.affectedReport ?? currentReport
    const when = cutoff ? ` at ${cutoff}` : ''
    const cleared = outcome.clearanceMonth ? ` Estimated queue clearance in ${outcome.clearanceMonth}.` : ''
    return `${heading} ${reports}${explainBasis(outcome)}Cannot compare${when}. ${message}${cleared}`
  }

  const { changeMonths, direction, previousRemainingMonths, currentRemainingMonths, previous, current } = outcome
  const distance = Math.abs(changeMonths)
  const movement = distance === 0
    ? `both estimate completion in ${current.completionMonth} (unchanged)`
    : `put completion at ${previous.completionMonth} then ${current.completionMonth} ` +
      `(${distance} month${distance === 1 ? '' : 's'} ${direction})`
  const counts = previous.observed && current.observed
    ? `Processing counts for this category ${previous.observed.completed} → ${current.observed.completed}. `
    : ''
  return `${heading} ${explainBasis(outcome)}Reports ${previousReport} and ${currentReport} ${movement}. ` +
    `Remaining wait in months ${previousRemainingMonths} → ${currentRemainingMonths}. ` +
    counts + `Method ${current.method.id} (${current.method.version}).`
}
