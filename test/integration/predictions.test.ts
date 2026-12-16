import assert from 'node:assert/strict'
import { test } from 'node:test'
import { parseQuestion } from '../../src/comparison/question.ts'
import { syntheticResponse } from '../../src/demo/transport.ts'
import { liveEndpoint, readComparison, type Send } from '../../src/predictions/client.ts'
import { apiResponse, type ApiResponse } from '../../src/predictions/response.ts'

const input = { submitted: '2025-02', timing: 'mid', report: '2025-09', basis: 'auto' }

type Query = {
  live?: boolean
  bureau?: string
  category?: string
  submitted: string
  timing?: string
  report?: string
  basis?: string
}
type Compared = Extract<ApiResponse, { status: 'compared' }>
type Mutation = (body: Compared) => void

const requestComparison = ({ live = false, ...fields }: Query, send: Send) => {
  const question = parseQuestion({ bureau: 'Tokyo', category: 'permanent-residence', ...fields }, { live })
  assert.ok('group' in question)
  return readComparison(question, { live, send, now: () => Date.parse('2026-04-01T00:00:00Z') })
}

const fixture = async (query: Query, send: Send = syntheticResponse) => {
  const result = await requestComparison(query, send)
  assert.ok('status' in result)
  return result
}

const projected = async (query: Query) => {
  const result = await fixture(query)
  assert.equal(result.status, 'compared')
  return result
}

const unavailable = async (query: Query) => {
  const result = await fixture(query)
  assert.equal(result.status, 'unavailable')
  return result
}

const unavailablePair = async (query: Query) => {
  const result = await unavailable(query)
  const { previous, current } = result
  assert.ok(previous && current)
  return { ...result, previous, current }
}

// Mutations intentionally break the wire contract, after validating a known-good example.
const rejectMutation = async <T>(query: Query, valid: T, mutate: (body: T) => void) => {
  mutate(valid)
  const result = await requestComparison(query, () => Response.json(valid))
  assert.deepEqual(result, { error: 'invalid_response' }, String(mutate))
}

const reject = async (query: Query, mutate: Mutation) => {
  await rejectMutation(query, await projected(query), mutate)
}

test('sends one GET per call and leaves omitted defaults to the service', async () => {
  const requests: [string, string, Record<string, string>][] = []
  const capture: Send = request => {
    const url = new URL(request.url)
    requests.push([request.method, url.origin + url.pathname, Object.fromEntries(url.searchParams)])
    assert.equal(request.redirect, 'error')
    assert.equal(request.credentials, 'omit')
    return syntheticResponse(request)
  }
  const group = { location: 'tokyo', application_type: 'permanent_residence', submitted_from: '2025-02' }
  const published = await fixture({ ...input, basis: 'published' }, capture)
  const latest = await fixture({ submitted: '2025-02', basis: 'auto' }, capture)
  const local = 'https://synthetic.invalid/predictions/compare'
  assert.deepEqual(requests, [
    ['GET', local, { ...group, basis: 'published', submission_timing: 'mid', reporting_month: '2025-09' }],
    ['GET', local, { ...group, basis: 'auto' }],
  ])
  assert.equal(published.resolved_basis, 'published')
  assert.equal(published.timing_defaulted, false)
  assert.equal(latest.timing_defaulted, true)
  assert.equal(latest.group.submission_timing, 'mid')
  assert.equal(latest.current_reporting_month, '2026-02')
})

test('live mode uses the fixed public route and checks the supplied group', async () => {
  const wire = await projected(input)
  const group = { location: 'osaka', application_type: 'status_change' }
  for (const item of [wire, wire.previous, wire.current]) Object.assign(item.group, group)

  const queries: Record<string, string>[] = []
  const osaka = { ...input, bureau: 'Osaka', category: 'status-change', live: true }
  const result = await requestComparison(osaka, request => {
    const url = new URL(request.url)
    assert.equal(request.method, 'GET')
    assert.equal(url.origin + url.pathname, liveEndpoint)
    assert.equal(liveEndpoint, 'https://www.jpvisapredict.com/api/predictions/compare')
    queries.push(Object.fromEntries(url.searchParams))
    return { status: 200, json: async () => wire }
  })
  assert.deepEqual(queries, [{
    ...group, submitted_from: '2025-02', submission_timing: 'mid', reporting_month: '2025-09', basis: 'auto',
  }])
  assert.deepEqual(result, wire)
  assert.deepEqual(await requestComparison({ ...input, live: true }, () => Response.json(wire)),
    { error: 'invalid_response' })
})

test('only two projected sides with matched identity and complete evidence may be compared', async () => {
  for (const mutate of [
    b => { b.group.location = 'osaka' },
    b => { b.group.submitted_from = '2025-01' },
    b => { b.current.group.submission_timing = 'late' },
    b => { b.timing_defaulted = true },
    b => { b.current.reporting_month = '2025-10' },
    b => {
      b.previous_reporting_month = b.previous.reporting_month = '2025-07'
      b.previous.remaining_months = 4
    },
    b => { b.current.status = 'cleared' },
    b => { Object.assign(b.previous, { status: 'stale' }) },
    b => { Reflect.deleteProperty(b, 'previous') },
    b => { b.previous.p50_month = null },
    b => { b.current.p20_month = '2025-12' },
    b => { b.previous.p80_month = '2025-10' },
    b => { b.previous.p20_month = '2025-01' },
    b => { for (const side of [b.previous, b.current]) Object.assign(side.provenance, { method: 'legacy' }) },
    b => { Object.assign(b.current.provenance, { metric: 'p20_month' }) },
    b => { b.current.provenance.model_version = 'other' },
    b => { b.current.provenance.model_signature = 'a'.repeat(64) },
    b => { Object.assign(b.previous.observed ?? assert.fail(), { processed: -1 }) },
    b => { Object.assign(b.current.observed ?? assert.fail(), { scope: 'bureau_application_type' }) },
    b => { b.current.observed = null },
    b => { Reflect.deleteProperty(b.current.observed ?? assert.fail(), 'pending') },
    b => { b.current.provenance.source = 'reconstructed' },
    b => { b.current.provenance.release_id = null },
    b => { b.current.provenance.release_id = b.previous.provenance.release_id },
    b => { b.current.provenance.release_revision = 0 },
    b => { b.current.provenance.release_kind = 'correction' },
    b => { b.current.provenance.release_revision = 2 },
    b => { b.previous.provenance.published_at = null },
    b => { b.current.provenance.published_at = '2024-01-01T00:00:00Z' },
    b => { b.current.remaining_months = 1 },
    b => {
      b.current.p50_month = b.current.reporting_month
      b.current.remaining_months = 0
    },
    b => { Object.assign(b, { change_months: 1, direction: 'later' }) },
    b => { b.direction = 'earlier' },
    b => { b.requested_basis = 'reconstructed' },
    b => { b.fallback_reason = 'incompatible_model_versions' },
    b => { b.limitations = [] },
    b => { b.limitations.push('group_estimate_only') },
    b => { b.limitations.push('fixture-only') },
  ] satisfies Mutation[]) await reject(input, mutate)
})

test('reconstruction uses one dataset, build and generation instant with no release metadata', async () => {
  const query = { ...input, report: '2026-01' }
  for (const mutate of [
    b => { b.previous.provenance.dataset_revision = 'a'.repeat(64) },
    b => { b.current.provenance.build_id = 'b'.repeat(64) },
    b => { b.current.provenance.generated_at = '2026-03-15T09:00:00.000001Z' },
    b => { b.current.provenance.release_id = 'a'.repeat(64) },
    b => { b.current.provenance.release_kind = 'monthly' },
    b => { b.previous.provenance.published_at = b.previous.provenance.generated_at },
    b => { b.fallback_reason = null },
    b => { Object.assign(b, { fallback_reason: 'provider_error' }) },
    b => { b.limitations = ['group_estimate_only', 'reconstruction_only', 'reconstruction_only'] },
  ] satisfies Mutation[]) await reject(query, mutate)

  for (const [requested, selected] of [['published', 'reconstructed'], ['reconstructed', 'published']] as const) {
    const body = await projected({ ...input, basis: selected })
    body.requested_basis = requested
    const answer = await requestComparison({ ...input, basis: requested }, () => Response.json(body))
    assert.deepEqual(answer, { error: 'invalid_response' })
  }
})

test('valid zero counts, absent bands and a publication correction are preserved', async () => {
  const valid = await projected(input)
  assert.ok(valid.previous.observed)
  valid.previous.observed.processed = 0
  valid.current.p20_month = valid.current.p80_month = null
  Object.assign(valid.previous.provenance, {
    release_kind: 'correction', release_revision: 2, supersedes: 'a'.repeat(64), build_id: 'b'.repeat(64),
    generated_at: '2025-11-15T10:00:00Z', published_at: '2025-11-15T10:00:01Z',
  })
  assert.deepEqual(await requestComparison(input, () => Response.json(valid)), valid)
})

test('cleared and unavailable results preserve validated evidence without movement', async () => {
  const clearedQuery = { ...input, submitted: '2024-12' }
  const cleared = await unavailablePair(clearedQuery)
  assert.equal(cleared.reason, 'already_cleared')
  assert.equal(cleared.previous.status, 'cleared')
  assert.equal(cleared.previous.p50_month, '2025-08')
  assert.equal(cleared.previous.remaining_months, 0)
  assert.equal('change_months' in cleared, false)

  for (const mutate of [
    b => { Object.assign(b, { change_months: 0 }) },
    b => { b.reason_params.reporting_month = '2025-07' },
    b => { b.reason_params.reporting_month = '2025-09' },
    b => { Object.assign(b.reason_params, { clearance_month: '2025-08' }) },
    b => { b.previous.p50_month = '2025-09' },
    b => { b.previous.p50_month = '2024-11' },
    b => { b.previous.remaining_months = 1 },
    b => { b.current.group.location = 'osaka' },
    b => { Object.assign(b, { current: null }) },
  ] satisfies ((body: typeof cleared) => void)[]) {
    await rejectMutation(clearedQuery, structuredClone(cleared), mutate)
  }

  const incompleteQuery = { ...input, submitted: '2025-03' }
  const incomplete = await unavailablePair(incompleteQuery)
  assert.equal(incomplete.reason, 'incomplete_evidence')
  assert.equal(incomplete.previous.p50_month, null)
  assert.equal(incomplete.previous.remaining_months, null)
  assert.equal(incomplete.previous.observed, null)
  await rejectMutation(incompleteQuery, structuredClone(incomplete), b => { b.previous.remaining_months = 0 })
  await rejectMutation(incompleteQuery, structuredClone(incomplete), b => { b.previous.reason = null })
  await rejectMutation(incompleteQuery, structuredClone(incomplete), b => { b.reason = 'unavailable_p50' })

  const fallbackQuery = { ...input, report: '2026-01' }
  const { change_months, direction, ...withFallback } = await projected(fallbackQuery)
  Object.assign(withFallback, {
    status: 'unavailable', reason: 'unavailable_p50', reason_params: { reporting_month: '2026-01' },
  })
  Object.assign(withFallback.current, {
    status: 'unavailable', reason: 'unavailable_p50', p20_month: null, p50_month: null,
    p80_month: null, remaining_months: null,
  })
  assert.equal(withFallback.fallback_reason, 'incompatible_model_versions')
  assert.deepEqual(await requestComparison(fallbackQuery, () => Response.json(withFallback)), withFallback)

  const missingQuery = { ...input, submitted: '2025-01' }
  const missing = await unavailable(missingQuery)
  assert.equal(missing.reason, 'missing_previous_report')
  assert.deepEqual([missing.previous, missing.current, missing.resolved_basis, missing.fallback_reason],
    [null, null, null, null])
  await rejectMutation(missingQuery, structuredClone(missing), b => { b.reason_params.reporting_month = '2025-09' })
  await rejectMutation(missingQuery, structuredClone(missing), b => { b.reason = 'already_cleared' })
  await rejectMutation(missingQuery, structuredClone(missing), b => { b.reason = 'stale_evidence' })
})

test('latest live comparisons reject stale success and accept the matching abstention', async () => {
  const query = { submitted: '2025-02', basis: 'auto' }
  const older = (value: ApiResponse) =>
    apiResponse.parse(JSON.parse(JSON.stringify(value).replaceAll('2025-', '1999-').replaceAll('2026-', '2000-')))
  const old = older(await fixture(query))
  const stale = older(await fixture({ ...query, timing: 'late' }))
  assert.equal(stale.status, 'unavailable')
  assert.equal(stale.reason, 'stale_evidence')

  // The same archived comparison is valid when requested by explicit report.
  const latest = { ...query, submitted: '1999-02', live: true }
  assert.deepEqual(await requestComparison({ ...latest, report: '2000-02' }, () => Response.json(old)), old)
  assert.deepEqual(await requestComparison(latest, () => Response.json(old)), { error: 'invalid_response' })
  assert.deepEqual(await requestComparison({ ...latest, timing: 'late' }, () => Response.json(stale)), stale)
})

test('HTTP status, transport failures and invalid JSON stay separate from a missing release', async () => {
  for (const send of [
    () => { throw new Error('sensitive failure') },
    () => new Response('sensitive failure', { status: 503 }),
    () => Response.redirect('https://elsewhere.invalid/'),
    () => ({ status: 200, redirected: true, json: async () => ({}) }),
  ]) assert.deepEqual(await requestComparison(input, send), { error: 'provider_error' })
  assert.deepEqual(await requestComparison(input, () => new Response('not JSON')), { error: 'invalid_response' })
})

test('each release requires a closed reporting month in Japan and valid timestamp order', async () => {
  const query = { ...input, report: '2026-02', basis: 'published' }
  const valid = await projected(query)
  valid.current.provenance.generated_at = '2026-02-28T15:00:00Z' // 1 March, 00:00 JST
  assert.deepEqual(await requestComparison(query, () => Response.json(valid)), valid)

  await reject(query, b => { b.current.provenance.generated_at = '2026-02-28T14:59:59Z' })
  await reject(query, b => {
    b.current.provenance.generated_at = '2026-03-10T10:00:00.000002Z'
    b.current.provenance.published_at = '2026-03-10T19:00:00.000001+09:00'
  })
  await reject(query, b => { b.current.provenance.generated_at = '2026-03-01T00:00:00.1234567Z' })
  const replay = { ...input, report: '2026-01', basis: 'reconstructed' }
  await reject(replay, b => { b.previous.provenance.generated_at = '1900-01-01T00:00:00Z' })
  await reject(replay, b => { b.previous.provenance.generated_at = '2026-01-31T23:59:59+09:00' })
})

test('offline projected scenarios have positive waits across signs and year boundaries', async () => {
  for (const [submitted, report, direction, waits] of [
    ['2025-02', '2025-08', 'later', [3, 3]],
    ['2025-02', '2025-09', 'unchanged', [3, 2]],
    ['2025-02', '2025-10', 'unchanged', [2, 1]],
    ['2025-05', '2025-10', 'earlier', [3, 1]],
    ['2024-02', '2025-01', 'later', [1, 2]],
  ] as const) {
    const result = await projected({ ...input, submitted, report })
    assert.equal(result.direction, direction)
    assert.deepEqual([result.previous.remaining_months, result.current.remaining_months], waits)
  }
})
