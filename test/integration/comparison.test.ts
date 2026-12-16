import assert from 'node:assert/strict'
import { test } from 'node:test'
import { compare } from '../../src/comparison/compare.ts'
import { outputSchema } from '../../src/comparison/result.ts'
import { syntheticResponse } from '../../src/demo/transport.ts'
import type { Send } from '../../src/predictions/client.ts'
import { createProvider } from '../../src/predictions/provider.ts'
import { apiResponse } from '../../src/predictions/response.ts'

const simulate = (input: unknown, send: Send = syntheticResponse) => compare(input, createProvider({ send }))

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
  ['2025-10', '2025-09', '2025-12', '2025-11', -1, 3, 1],
  ['2025-01', '2024-12', '2025-01', '2025-03', 2, 1, 2],
] as const) {
  test('compares completion and remaining wait at the ' + report + ' cutoff', async () => {
    const submissions: Record<string, string> = { '2025-01': '2024-02', '2025-10': '2025-05' }
    const submitted = submissions[report] ?? query.submitted
    const answer = await simulate({ ...query, submitted, report })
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
  [{ report: '2025-11' }, 'missing_current_report'],
  [{ report: '2025-07' }, 'missing_previous_report'],
  [{ submitted: '2025-01' }, 'missing_previous_report'],
  [{ timing: 'early' }, 'incompatible_methods'],
  [{ timing: 'late', report: undefined }, 'stale_evidence'],
  [{ submitted: '2025-03' }, 'incomplete_evidence'],
  [{ submitted: '2025-04' }, 'provider_error'],
  [{ bureau: 'Osaka' }, 'unsupported_input'],
  [{ bureau: 'Chubu Airport', category: 'status-change' }, 'unsupported_input'],
  [{ category: 'student' }, 'unsupported_input'],
  [{ timing: 'unknown' }, 'unsupported_input'],
  [{ submitted: '0000-02' }, 'unsupported_input'],
  [{ report: '2025-13' }, 'unsupported_input'],
  [{ report: '2025-09\n' }, 'unsupported_input'],
  [{ report: '2025-01' }, 'unsupported_input'],
] as const) {
  test('abstains for ' + reason + ' with ' + JSON.stringify(input), async () => {
    const answer = await simulate({ ...query, ...input })
    assert.match(answer.source, /Synthetic/)
    assert.equal(answer.outcome.status, 'unavailable')
    assert.equal(answer.outcome.reason, reason)
    assert.equal('changeMonths' in answer.outcome, false)
  })
}

test('asks for the submission year without fetching reports', async () => {
  for (const submitted of ['02', 'February', 'Feb', 'feb.', 'Sept', 'Sep.', undefined]) {
    const answer = await simulate({ ...query, submitted }, () => assert.fail('unexpected lookup'))
    assert.equal(answer.outcome.status, 'clarification')
    assert.equal(answer.outcome.reason, 'submission_required')
    assert.equal('changeMonths' in answer.outcome, false)
  }
})

test('two individually valid but different model versions cannot support a comparison', async () => {
  let reads = 0
  const respond = (currentVersion: string): Send => async request => {
    reads++
    const payload = apiResponse.parse(await syntheticResponse(request).json())
    assert.equal(payload.status, 'compared')
    payload.previous.provenance.model_version = '1'
    payload.current.provenance.model_version = currentVersion
    return Response.json(apiResponse.parse(payload))
  }

  const matching = await simulate(query, respond('1'))
  assert.equal(matching.outcome.status, 'compared')
  const mismatch = await simulate(query, respond('2'))
  assert.equal(mismatch.outcome.status, 'unavailable')
  assert.equal(mismatch.outcome.reason, 'invalid_response')
  assert.ok(!('changeMonths' in mismatch.outcome))
  assert.ok(!('direction' in mismatch.outcome))
  assert.equal(reads, 2)
})

test('provider errors do not trigger retries or a local fallback', async () => {
  let count = 0
  const failure = await simulate(query, () => {
    count++
    throw new Error('sensitive data')
  })
  assert.equal(count, 1)
  assert.equal(failure.outcome.status, 'unavailable')
  assert.equal(failure.outcome.reason, 'provider_error')
  assert.doesNotMatch(JSON.stringify(failure), /sensitive data/)
})

test('unsupported values and ambiguous years need no simulated request', async () => {
  let reads = 0
  for (const patch of [{ submitted: 'February' }, { timing: 'noon' }, { basis: 'live' }, { report: '0001-01' }]) {
    await simulate({ ...query, ...patch }, () => {
      reads++
      throw new Error('unexpected lookup')
    })
  }
  assert.equal(reads, 0)
})

test('all submission timings and a selected reporting month reach the endpoint unchanged', async () => {
  const calls: (string | null)[][] = []
  for (const timing of ['early', 'mid', 'late']) {
    await simulate({ ...query, timing }, request => {
      const params = new URL(request.url).searchParams
      calls.push([params.get('submission_timing'), params.get('reporting_month')])
      return syntheticResponse(request)
    })
  }
  assert.deepEqual(calls, [['early', '2025-09'], ['mid', '2025-09'], ['late', '2025-09']])
})
