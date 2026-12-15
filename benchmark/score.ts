// The expected values are independent of the calendar and evidence code under test.
function matchesEstimate(expected, outcome) {
  const direction = expected.change === 0 ? 'unchanged' : expected.change > 0 ? 'later' : 'earlier'
  return outcome.status === 'compared' &&
    outcome.changeMonths === expected.change &&
    outcome.direction === direction &&
    outcome.resolvedBasis === (expected.basis ?? 'published') &&
    outcome.fallbackReason === (expected.fallback ?? null) &&
    outcome.previous.completionMonth === expected.months[0] &&
    outcome.current.completionMonth === expected.months[1] &&
    outcome.previousRemainingMonths === expected.waits[0] &&
    outcome.currentRemainingMonths === expected.waits[1]
}

export function score(rows) {
  const totals = {
    correctMovements: 0, correctUnchanged: 0, justifiedAbstentions: 0,
    falseChanges: 0, missedChanges: 0, unsupportedComparisons: 0, failures: [],
  }
  for (const { name, expected, outcome } of rows) {
    const compared = outcome.status === 'compared'
    if (expected.reason) {
      const status = expected.reason === 'submission_required' ? 'clarification' : 'unavailable'
      const claim = compared || 'changeMonths' in outcome || 'direction' in outcome
      if (claim) totals.unsupportedComparisons++
      if (!claim && outcome.status === status && outcome.reason === expected.reason) {
        totals.justifiedAbstentions++
      } else {
        totals.failures.push(name)
      }
      continue
    }

    const moved = compared && outcome.changeMonths !== 0
    if (expected.change === 0 && moved) totals.falseChanges++
    if (expected.change !== 0 && !moved) totals.missedChanges++
    if (!matchesEstimate(expected, outcome)) totals.failures.push(name)
    else if (moved) totals.correctMovements++
    else totals.correctUnchanged++
  }
  return totals
}
