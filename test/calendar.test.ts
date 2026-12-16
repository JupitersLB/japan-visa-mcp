import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  afterCutoff, compareInstants, directionOf, eligibleLatest, monthsBetween, previousMonth,
} from '../src/comparison/calendar.ts'

test('movement compares absolute dates, each wait uses its own report', () => {
  for (const [before, after, delta, direction, waits] of [
    ['2026-12', '2027-01', 1, 'later', [12, 12]],
    ['2027-01', '2026-12', -1, 'earlier', [13, 11]],
    ['2026-04', '2026-04', 0, 'unchanged', [4, 3]],
  ] as const) {
    assert.equal(monthsBetween(before, after), delta)
    assert.equal(directionOf(delta), direction)
    assert.deepEqual([monthsBetween('2025-12', before), monthsBetween('2026-01', after)], waits)
  }
})

test('eligibility rolls over in Japan and excludes the future', () => {
  const boundary = Date.parse('2026-12-31T15:00:00Z')
  assert.equal(eligibleLatest('2026-09', boundary - 1), true)
  assert.equal(eligibleLatest('2026-09', boundary), false)
  assert.equal(eligibleLatest('2026-10', boundary), true)
  assert.equal(eligibleLatest('2027-01', boundary - 1), false)
  assert.equal(eligibleLatest('2027-01', boundary), true)
})

test('the closed-month boundary includes leap day and handles year rollover', () => {
  assert.equal(afterCutoff('2024-02-29T14:59:59.999999Z', '2024-02'), false)
  assert.equal(afterCutoff('2024-03-01T00:00:00+09:00', '2024-02'), true)
  assert.equal(afterCutoff('2026-12-31T15:00:00Z', '2026-12'), true)
})

test('timestamp comparisons honour offsets and microseconds within one millisecond', () => {
  const utc = '2026-12-31T15:00:00.123Z'
  assert.equal(compareInstants(utc, '2027-01-01T00:00:00.123000+09:00'), 0)
  assert.ok(compareInstants(utc, '2027-01-01T00:00:00.123001+09:00') < 0)
  assert.ok(compareInstants(utc, '2026-12-31T15:00:00.122999Z') > 0)
})

test('the previous report crosses January without losing leading zeroes', () => {
  assert.equal(previousMonth('2026-01'), '2025-12')
  assert.equal(previousMonth('0001-02'), '0001-01')
})
