import assert from 'node:assert/strict'
import { test } from 'node:test'
import { compare, compareReports, lookupReport, outputSchema, prepareComparison } from '../src/comparison.ts'
import { readReport } from '../src/fixtures.ts'

const query = {
  bureau: 'Tokyo',
  category: 'permanent-residence',
  submitted: '2025-02',
  timing: 'mid',
  report: '2025-09',
}

for (const [report, previousReport, previousMonth, currentMonth, change, previousWait, currentWait] of [
  ['2025-08', '2025-07', '2025-10', '2025-11', 1, 3, 3],
  ['2025-09', '2025-08', '2025-11', '2025-11', 0, 3, 2],
  ['2025-10', '2025-09', '2025-11', '2025-10', -1, 2, 0],
  ['2025-01', '2024-12', '2024-12', '2025-02', 2, 0, 1],
]) {
  test('compares completion and remaining wait at the ' + report + ' cutoff', async () => {
    const submitted = report === '2025-01' ? '2024-02' : query.submitted
    const answer = await compare({ ...query, submitted, report }, readReport)
    const { outcome } = outputSchema.parse(answer)
    assert.match(answer.source, /Synthetic.*Japan Visa Predictions/)
    assert.equal(outcome.status, 'compared')
    assert.equal(outcome.previous.report, previousReport)
    assert.equal(outcome.current.report, report)
    assert.equal(outcome.previous.completionMonth, previousMonth)
    assert.equal(outcome.current.completionMonth, currentMonth)
    assert.equal(outcome.changeMonths, change)
    assert.equal(outcome.previousRemainingMonths, previousWait)
    assert.equal(outcome.currentRemainingMonths, currentWait)
    assert.equal(outcome.previous.provenance.kind, 'synthetic')
    assert.equal(outcome.current.provenance.kind, 'synthetic')
    assert.deepEqual(outcome.previous.method, outcome.current.method)
    assert.notDeepEqual(outcome.previous.observed, outcome.current.observed)
    assert.ok(outcome.current.band)
    if (report === '2025-01') assert.equal(outcome.previous.band, undefined)
  })
}

for (const [input, reason] of [
  [{ report: '2025-11' }, 'missing_current'],
  [{ report: '2025-07' }, 'missing_previous'],
  [{ submitted: '2025-01' }, 'missing_previous'],
  [{ timing: 'early' }, 'incompatible_method'],
  [{ timing: 'late' }, 'stale_report'],
  [{ submitted: '2025-03' }, 'partial_release'],
  [{ submitted: '2025-04' }, 'provider_error'],
  [{ bureau: 'Osaka' }, 'unsupported_input'],
  [{ category: 'student' }, 'unsupported_input'],
  [{ timing: 'unknown' }, 'unsupported_input'],
  [{ submitted: '0000-02' }, 'unsupported_input'],
  [{ report: '2025-13' }, 'unsupported_input'],
  [{ report: '2025-09\n' }, 'unsupported_input'],
  [{ report: '2025-01' }, 'unsupported_input'],
]) {
  test('abstains for ' + reason + ' with ' + JSON.stringify(input), async () => {
    const answer = await compare({ ...query, ...input }, readReport)
    assert.match(answer.source, /Synthetic/)
    assert.equal(answer.outcome.status, 'unavailable')
    assert.equal(answer.outcome.reason, reason)
    assert.equal('changeMonths' in answer.outcome, false)
  })
}

test('asks for the submission year without fetching reports', async () => {
  for (const submitted of ['02', 'February', undefined]) {
    const answer = await compare({ ...query, submitted }, () => assert.fail('unexpected lookup'))
    assert.equal(answer.outcome.status, 'clarification')
    assert.equal(answer.outcome.reason, 'submission_required')
    assert.equal('changeMonths' in answer.outcome, false)
  }
})

test('validates provider evidence before a movement can be reported', async () => {
  for (const [patch, reason] of [
    [{ group: { bureau: 'Tokyo', category: 'permanent-residence', submitted: '2025-02', timing: 'late' } }, 'wrong_group'],
    [{ report: '2025-07' }, 'wrong_cutoff'],
    [{ report: '2025-00' }, 'invalid_snapshot'],
    [{ completionMonth: '2025-08' }, 'invalid_snapshot'],
    [{ band: { p20: '2025-12', p80: '2025-10' } }, 'invalid_snapshot'],
    [{ method: { id: 'fixture-calendar-forecast' } }, 'invalid_snapshot'],
    [{ provenance: { kind: 'reconstructed', reference: 'unverified' } }, 'invalid_snapshot'],
    [{ observed: { received: 73, completed: -1, pending: 300 } }, 'invalid_snapshot'],
  ]) {
    const answer = await compare(query, async (group, report) => {
      const snapshot = await readReport(group, report)
      return report === query.report ? { ...snapshot, ...patch } : snapshot
    })
    assert.equal(answer.outcome.status, 'unavailable')
    assert.equal(answer.outcome.reason, reason)
    assert.equal('changeMonths' in answer.outcome, false)
  }
})

test('two lookups compose to an identical comparison and verify cutoff identity', async () => {
  const prepared = prepareComparison(query)
  const previous = await lookupReport(prepared.group, prepared.previousReport, readReport)
  const current = await lookupReport(prepared.group, prepared.currentReport, readReport)

  assert.deepEqual(compareReports(prepared, previous, current), await compare(query, readReport))
  const reversed = compareReports(prepared, current, previous)
  assert.equal(reversed.outcome.status, 'unavailable')
  assert.equal(reversed.outcome.reason, 'wrong_cutoff')
})
