import { reasons } from './endpoint.ts'

export function describe({ source, outcome }) {
  const { group, currentReport, previousReport, message } = outcome
  if (!group) return `${source}. Group estimates only. ${message}`

  const timing = group.timing + (outcome.timingDefaulted ? ' by default' : '')
  const heading = `${source}. Tokyo permanent residence group, ${group.submitted} (${timing}).`
  if (outcome.status === 'unavailable') {
    const cutoff = outcome.affectedReport ?? currentReport
    const when = cutoff ? ` at ${cutoff}` : ''
    const cleared = outcome.clearanceMonth ? ` Estimated queue clearance in ${outcome.clearanceMonth}.` : ''
    return `${heading} Cannot compare${when}. ${message}${cleared}`
  }

  const { changeMonths, direction, previousRemainingMonths, currentRemainingMonths, previous, current } = outcome
  const distance = Math.abs(changeMonths)
  const movement = distance === 0
    ? `both estimate completion in ${current.completionMonth} (unchanged)`
    : `put completion at ${previous.completionMonth} then ${current.completionMonth} ` +
      `(${distance} month${distance === 1 ? '' : 's'} ${direction})`
  const fallback = outcome.fallbackReason === 'incompatible_version'
    ? 'The published model versions differ. '
    : outcome.fallbackReason ? reasons[outcome.fallbackReason] + ' ' : ''
  const evidence = outcome.resolvedBasis === 'published'
    ? 'Simulated published estimates.'
    : fallback + 'Both estimates are reconstructed and may reflect later data corrections.'
  return `${heading} ${evidence} Reports ${previousReport} and ${currentReport} ${movement}. ` +
    `Remaining wait in months ${previousRemainingMonths} → ${currentRemainingMonths}. ` +
    `Bureau processing counts for this category ${previous.observed.completed} → ${current.observed.completed}. ` +
    `Method ${current.method.id} (${current.method.version}).`
}
