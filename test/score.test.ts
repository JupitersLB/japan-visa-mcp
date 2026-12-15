import assert from 'node:assert/strict'
import { test } from 'node:test'
import { score } from '../benchmark/score.ts'

test('scoring distinguishes wrong changes, missed changes and unsupported answers', () => {
  const change = { status: 'compared', changeMonths: 1 }
  const still = { status: 'compared', changeMonths: 0 }
  const absence = { status: 'unavailable', reason: 'missing_previous' }
  const rows = [
    { name: 'false', expected: { change: 0 }, outcome: change },
    { name: 'missed', expected: { change: -1 }, outcome: still },
    { name: 'unnecessary refusal', expected: { change: 1 }, outcome: absence },
    { name: 'wrong direction', expected: { change: -1 }, outcome: change },
    { name: 'unsupported', expected: { reason: 'incompatible_method' }, outcome: change },
    { name: 'justified', expected: { reason: 'missing_previous' }, outcome: absence },
    { name: 'wrong reason', expected: { reason: 'stale_report' }, outcome: absence },
  ]
  assert.deepEqual(score(rows), {
    correctMovements: 0, correctUnchanged: 0, justifiedAbstentions: 1,
    falseChanges: 1, missedChanges: 2, unsupportedComparisons: 1,
    failures: ['false', 'missed', 'unnecessary refusal', 'wrong direction', 'unsupported', 'wrong reason'],
  })
})
