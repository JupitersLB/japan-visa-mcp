import assert from 'node:assert/strict'
import { test } from 'node:test'
import { parseQuestion } from '../src/comparison/question.ts'

const live = { live: true }
const group = { bureau: 'Chubu Airport', category: 'status-change', submitted: '2025-01' }

test('known aliases resolve to the same group and preserve the default timing flag', () => {
  for (const bureau of ['Chubu Airport', 'chubu_airport', 'CHUBU-AIRPORT']) {
    const question = parseQuestion({ ...group, bureau, category: 'status_change' }, live)
    assert.deepEqual(question, {
      group: { ...group, timing: 'mid' }, timingDefaulted: true, requestedBasis: 'auto', report: undefined,
    })
  }
  const explicit = parseQuestion({ ...group, timing: 'mid', report: '2025-01', basis: 'published' }, live)
  assert.ok('group' in explicit)
  assert.equal(explicit.timingDefaulted, false)
  assert.equal(explicit.report, '2025-01')
  assert.equal(explicit.requestedBasis, 'published')
})

test('a month alone needs a year, malformed dates and unexpected fields are rejected', () => {
  for (const submitted of ['  Sept. ', 'february', '9', '']) {
    assert.deepEqual(parseQuestion({ ...group, submitted }, live), { error: 'submission_required' })
  }
  for (const patch of [
    { submitted: '2025-1' }, { report: '2024-12' }, { report: '2025-02\n' },
    { category: 'status_change?extra=true' }, { live: true },
  ]) {
    assert.deepEqual(parseQuestion({ ...group, ...patch }, live), { error: 'unsupported_input' })
  }
  assert.deepEqual(parseQuestion(group, { live: false }), { error: 'unsupported_input' })
})
