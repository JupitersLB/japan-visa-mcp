export function describe({ source, outcome }) {
  const { group, currentReport, previousReport, message } = outcome
  if (!group) return `${source}. Group estimates only. ${message}`

  const heading = `${source}. Tokyo permanent residence group, ${group.submitted} (${group.timing}).`
  const reports = `Reports ${previousReport} and ${currentReport}`
  if (outcome.status === 'unavailable') {
    return `${heading} ${reports}. Cannot compare. ${message}`
  }

  const { changeMonths, previousRemainingMonths, currentRemainingMonths, previous, current } = outcome
  const distance = Math.abs(changeMonths)
  const direction = changeMonths < 0 ? 'earlier' : 'later'
  const movement = distance === 0
    ? `both estimate completion in ${current.completionMonth} (unchanged)`
    : `put completion at ${previous.completionMonth} then ${current.completionMonth} ` +
      `(${distance} month${distance === 1 ? '' : 's'} ${direction})`
  return `${heading} ${reports} ${movement}. ` +
    `Remaining wait in months ${previousRemainingMonths} → ${currentRemainingMonths}. ` +
    `Recorded completions ${previous.observed.completed} → ${current.observed.completed}. ` +
    `Method ${current.method.id} v${current.method.version}.`
}
