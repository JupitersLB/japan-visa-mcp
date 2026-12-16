import assert from 'node:assert/strict'
import { test } from 'node:test'
import { score } from '../benchmark/score.ts'
import type { Estimate } from '../examples/cases.ts'

test('scoring distinguishes wrong changes, missed changes and unsupported answers', () => {
  const change = { status: 'compared', changeMonths: 1 }
  const still = { status: 'compared', changeMonths: 0 }
  const absence = { status: 'unavailable', reason: 'missing_previous_report' }
  const estimate = (change: number): Estimate => ({
    change, waits: [3, 2 + change], months: ['2026-04', ['2026-03', '2026-04', '2026-05'][change + 1]],
  })
  const rows = [
    { name: 'false', expected: estimate(0), outcome: change },
    { name: 'missed', expected: estimate(-1), outcome: still },
    { name: 'unnecessary refusal', expected: estimate(1), outcome: absence },
    { name: 'wrong direction', expected: estimate(-1), outcome: change },
    { name: 'unsupported', expected: { reason: 'incompatible_methods' }, outcome: change },
    { name: 'justified', expected: { reason: 'missing_previous_report' }, outcome: absence },
    { name: 'wrong reason', expected: { reason: 'stale_evidence' }, outcome: absence },
  ]
  assert.deepEqual(score(rows), {
    correctMovements: 0, correctUnchanged: 0, justifiedAbstentions: 1,
    falseChanges: 1, missedChanges: 2, unsupportedComparisons: 1,
    failures: ['false', 'missed', 'unnecessary refusal', 'wrong direction', 'unsupported', 'wrong reason'],
  })
})

test('correct arithmetic cannot hide a missing fallback reason or the wrong basis', () => {
  const expected: Estimate = {
    change: 0, months: ['2026-04', '2026-04'], waits: [3, 2],
    basis: 'reconstructed', fallback: 'missing_published_history',
  }
  const outcome = {
    status: 'compared', direction: 'unchanged', changeMonths: 0,
    previous: { completionMonth: '2026-04' }, current: { completionMonth: '2026-04' },
    previousRemainingMonths: 3, currentRemainingMonths: 2,
    resolvedBasis: 'reconstructed', fallbackReason: 'missing_published_history',
  }
  const result = score([
    { name: 'valid', expected, outcome },
    { name: 'wrong basis', expected, outcome: { ...outcome, resolvedBasis: 'published' } },
    { name: 'silent fallback', expected, outcome: { ...outcome, fallbackReason: null } },
    { name: 'availability', expected: { reason: 'missing_current_report' },
      outcome: { status: 'unavailable', reason: 'missing_current_report', direction: 'unchanged' } },
  ])
  assert.equal(result.correctUnchanged, 1)
  assert.equal(result.unsupportedComparisons, 1)
  assert.deepEqual(result.failures, ['wrong basis', 'silent fallback', 'availability'])
})
