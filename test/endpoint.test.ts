import assert from 'node:assert/strict'
import { test } from 'node:test'
import { requestComparison } from '../src/endpoint.ts'
import { syntheticResponse } from '../src/synthetic-api.ts'

const input = { submitted: '2025-02', timing: 'mid', report: '2025-09', basis: 'auto' }

test('makes one GET with the proposed query and leaves omitted defaults to the service', async () => {
  const requests = []
  const capture = request => {
    const url = new URL(request.url)
    requests.push([request.method, url.pathname, Object.fromEntries(url.searchParams)])
    return syntheticResponse(request)
  }
  const group = { location: 'tokyo', application_type: 'permanent_residence', submitted_from: '2025-02' }
  const published = await requestComparison({ ...input, basis: 'published' }, capture)
  const latest = await requestComparison({ submitted: '2025-02', basis: 'auto' }, capture)
  assert.deepEqual(requests, [
    ['GET', '/predictions/compare', { ...group, basis: 'published', submission_timing: 'mid', reporting_month: '2025-09' }],
    ['GET', '/predictions/compare', { ...group, basis: 'auto' }],
  ])
  assert.equal(published.resolved_basis, 'published')
  assert.equal(published.timing_defaulted, false)
  assert.equal(latest.timing_defaulted, true)
  assert.equal(latest.group.submission_timing, 'mid')
  assert.equal(latest.current_reporting_month, '2026-02')
})

test('only a complete, consistent pair can reach the presentation layer', async () => {
  for (const mutate of [
    b => { b.group.location = 'osaka' },
    b => { b.group.submitted_from = '2025-01' },
    b => { b.current.group.submission_timing = 'late' },
    b => { b.timing_defaulted = true },
    b => { b.current.reporting_month = '2025-10' },
    b => { b.previous_reporting_month = b.previous.reporting_month = '2025-07'; b.previous.remaining_months = 4 },
    b => { b.current.status = 'cleared' },
    b => { b.previous.status = 'stale' },
    b => { delete b.previous },
    b => { b.previous.p50_month = null },
    b => { b.current.p20_month = '2025-12' },
    b => { b.previous.p80_month = '2025-10' },
    b => { b.previous.method_id = b.current.method_id = 'legacy' },
    b => { b.current.model_version = 'other' },
    b => { b.previous.observed.processed = -1 },
    b => { delete b.current.observed.pending },
    b => { b.current.source = 'live' },
    b => { b.current.provenance = 'reconstructed' },
    b => { b.current.release_id = null },
    b => { b.current.release_status = 'partial' },
    b => { b.previous.release_status = 'stale' },
    b => { b.previous.published_at = null },
    b => { b.current.published_at = '2024-01-01T00:00:00Z' },
    b => { b.current.remaining_months = 1 },
    b => { b.change_months = 1; b.direction = 'later' },
    b => { b.direction = 'earlier' },
    b => { b.requested_basis = 'reconstructed' },
    b => { b.fallback_reason = 'incompatible_version' },
  ]) {
    await reject(input, mutate)
  }
})

async function reject(query, mutate) {
  const valid = await requestComparison(query, syntheticResponse)
  assert.ok(valid.status)
  mutate(valid)
  const result = await requestComparison(query, () => Response.json(valid))
  assert.deepEqual(result, { error: 'invalid_response' }, String(mutate))
}

test('replay needs one revision and an honest basis, including on automatic fallback', async () => {
  const query = { ...input, report: '2026-01' }
  for (const mutate of [
    b => { b.previous.dataset_revision = 'other' },
    b => { b.current.release_id = 'invented' },
    b => { b.previous.published_at = b.previous.generated_at },
    b => { b.fallback_reason = null },
    b => { b.fallback_reason = 'provider_error' },
  ]) await reject(query, mutate)

  for (const [requested, selected] of [['published', 'reconstructed'], ['reconstructed', 'published']]) {
    const body = await requestComparison({ ...input, basis: selected }, syntheticResponse)
    body.requested_basis = requested
    const answer = await requestComparison({ ...input, basis: requested }, () => Response.json(body))
    assert.deepEqual(answer, { error: 'invalid_response' })
  }
})

test('valid zero counts and absent bands survive, invalid unavailable responses do not', async () => {
  const valid = await requestComparison(input, syntheticResponse)
  valid.previous.observed.processed = 0
  valid.current.p20_month = valid.current.p80_month = null
  assert.deepEqual(await requestComparison(input, () => Response.json(valid)), valid)
  const query = { ...input, submitted: '2024-12' }
  await reject(query, b => { b.change_months = 0 })
  await reject(query, b => { b.reason_params.reporting_month = '2025-07' })
  await reject(query, b => { b.reason_params.clearance_month = '2025-09' })
})

test('HTTP status, transport failures and invalid JSON stay separate from a missing release', async () => {
  for (const send of [
    () => { throw new Error('sensitive failure') },
    () => new Response('sensitive failure', { status: 503 }),
  ]) assert.deepEqual(await requestComparison(input, send), { error: 'provider_error' })
  assert.deepEqual(await requestComparison(input, () => new Response('not JSON')), { error: 'invalid_response' })
})

test('forecasts require a closed reporting month in Japan and distinct publication instants', async () => {
  const query = { ...input, report: '2026-02', basis: 'published' }
  const valid = await requestComparison(query, syntheticResponse)
  valid.current.generated_at = '2026-02-28T15:00:00Z' // 1 March, 00:00 JST
  assert.deepEqual(await requestComparison(query, () => Response.json(valid)), valid)

  await reject(query, b => { b.current.generated_at = '2026-02-28T14:59:59Z' })
  await reject(query, b => {
    b.current.generated_at = '1899-12-31T00:00:00Z'
    b.current.published_at = '1900-01-01T00:00:00Z'
  })
  await reject(query, b => { b.previous.published_at = '2026-03-10T19:00:00+09:00' })
  const replay = { ...input, report: '2026-01', basis: 'reconstructed' }
  await reject(replay, b => { b.previous.generated_at = '1900-01-01T00:00:00Z' })
  await reject(replay, b => { b.previous.generated_at = '2026-01-31T23:59:59+09:00' })
})
