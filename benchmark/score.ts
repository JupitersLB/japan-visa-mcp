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
      if (compared || 'changeMonths' in outcome) totals.unsupportedComparisons++
      if (outcome.status === status && outcome.reason === expected.reason && !('changeMonths' in outcome)) {
        totals.justifiedAbstentions++
        continue
      }
    } else {
      const moved = compared && outcome.changeMonths !== 0
      if (expected.change === 0 && moved) totals.falseChanges++
      if (expected.change !== 0 && !moved) totals.missedChanges++
      if (compared && outcome.changeMonths === expected.change &&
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
