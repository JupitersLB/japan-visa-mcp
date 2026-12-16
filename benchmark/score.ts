import type { Estimate } from '../examples/cases.ts'

// Score only fields that express a claim. Tests also supply incomplete or contradictory claims.
interface Claim {
  status: string
  reason?: string
  changeMonths?: number
  direction?: string
  resolvedBasis?: string | null
  fallbackReason?: string | null
  previous?: { completionMonth: string | null }
  current?: { completionMonth: string | null }
  previousRemainingMonths?: number
  currentRemainingMonths?: number
}

type Case = { name: string, expected: Estimate | { reason: string }, outcome: Claim }

// The expected values are independent of the calendar and evidence code under test.
const matchesEstimate = (expected: Estimate, outcome: Claim) => {
  const direction = expected.change === 0 ? 'unchanged' : expected.change > 0 ? 'later' : 'earlier'
  return outcome.status === 'compared' &&
    outcome.changeMonths === expected.change &&
    outcome.direction === direction &&
    outcome.resolvedBasis === (expected.basis ?? 'published') &&
    outcome.fallbackReason === (expected.fallback ?? null) &&
    outcome.previous?.completionMonth === expected.months[0] &&
    outcome.current?.completionMonth === expected.months[1] &&
    outcome.previousRemainingMonths === expected.waits[0] &&
    outcome.currentRemainingMonths === expected.waits[1]
}

export const score = (rows: Case[]) => {
  const failures: string[] = []
  const totals = {
    correctMovements: 0, correctUnchanged: 0, justifiedAbstentions: 0,
    falseChanges: 0, missedChanges: 0, unsupportedComparisons: 0, failures,
  }
  for (const { name, expected, outcome } of rows) {
    const compared = outcome.status === 'compared'
    if ('reason' in expected) {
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
