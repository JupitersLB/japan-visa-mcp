// The oracle is a literal table, independent of the month arithmetic in the tool.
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
      if (outcome.status === status && outcome.reason === expected.reason && !claim) {
        totals.justifiedAbstentions++
        continue
      }
    } else {
      const moved = compared && outcome.changeMonths !== 0
      if (expected.change === 0 && moved) totals.falseChanges++
      if (expected.change !== 0 && !moved) totals.missedChanges++
      if (compared && outcome.changeMonths === expected.change &&
          outcome.resolvedBasis === (expected.basis ?? 'published') &&
          outcome.fallbackReason === (expected.fallback ?? null) &&
          outcome.direction === (expected.change === 0 ? 'unchanged' : expected.change > 0 ? 'later' : 'earlier') &&
          outcome.previous.completionMonth === expected.months[0] &&
          outcome.current.completionMonth === expected.months[1] &&
          outcome.previousRemainingMonths === expected.waits[0] &&
          outcome.currentRemainingMonths === expected.waits[1]) {
        if (moved) totals.correctMovements++
        else totals.correctUnchanged++
        continue
      }
    }
    totals.failures.push(name)
  }
  return totals
}
