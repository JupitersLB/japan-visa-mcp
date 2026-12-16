import assert from 'node:assert/strict'
import { test } from 'node:test'
import { compare, type Provider } from '../src/comparison/compare.ts'
import type { Question } from '../src/comparison/question.ts'
import { localOutcome, outputSchema } from '../src/comparison/result.ts'
import { syntheticResponse } from '../src/demo/transport.ts'
import type { Send } from '../src/predictions/client.ts'
import { createProvider } from '../src/predictions/provider.ts'
import { apiResponse } from '../src/predictions/response.ts'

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

test('no implicit retries or local fallback on malformed evidence or a provider error', async () => {
  let count = 0
  const malformed = await simulate(query, async request => {
    count++
    const payload = apiResponse.parse(await (await syntheticResponse(request)).json())
    assert.equal(payload.status, 'compared')
    payload.current.provenance.model_version = 'other'
    return Response.json(payload)
  })
  assert.equal(count, 1)
  assert.equal(malformed.outcome.status, 'unavailable')
  assert.equal(malformed.outcome.reason, 'invalid_response')
  assert.ok(!('direction' in malformed.outcome))
  const failure = await simulate(query, () => {
    count++
    throw new Error('sensitive data')
  })
  assert.equal(count, 2)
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

test('the provider receives only canonical fields and cannot be selected by the caller', async () => {
  const reads: Question[] = []
  const provider: Provider = {
    live: true,
    read: async (question) => {
      reads.push(question)
      return localOutcome('provider_error', question)
    },
  }
  const input = { bureau: 'TOKYO', category: 'permanent_residence', submitted: '2025-02' }
  const rejected = await compare({ ...input, live: false }, provider)
  assert.equal(rejected.outcome.status, 'unavailable')
  assert.equal(rejected.outcome.reason, 'unsupported_input')
  assert.equal(reads.length, 0)

  const result = await compare(input, provider)
  assert.deepEqual(reads, [{
    group: { bureau: 'Tokyo', category: 'permanent-residence', submitted: '2025-02', timing: 'mid' },
    timingDefaulted: true, requestedBasis: 'auto', report: undefined,
  }])
  assert.match(result.source, /live/)
  assert.equal(result.outcome.status, 'unavailable')
  assert.equal(result.outcome.reason, 'provider_error')
  assert.ok(!('changeMonths' in result.outcome))
})
