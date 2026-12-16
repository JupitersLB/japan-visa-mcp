import assert from 'node:assert/strict'
import { test } from 'node:test'
import { compare } from '../../src/comparison/compare.ts'
import { syntheticResponse } from '../../src/demo/transport.ts'
import { createProvider } from '../../src/predictions/provider.ts'
import { apiResponse, type ApiResponse } from '../../src/predictions/response.ts'
import { demoResponse } from '../support/demo-response.ts'

const group = { bureau: 'Tokyo', category: 'permanent-residence', submitted: '2025-02' }
const query = { ...group, report: '2026-02', basis: 'published' }

// Use an ordinary published pair as the wire template. Dates and expected waits below are hand-calculated.
const published = async () => {
  const url = new URL('https://synthetic.invalid/predictions/compare')
  url.search = new URLSearchParams({
    location: 'tokyo', application_type: 'permanent_residence', submitted_from: '2025-02',
    reporting_month: '2026-02', basis: 'published',
  }).toString()
  const body = apiResponse.parse(await syntheticResponse(new Request(url)).json())
  assert.equal(body.status, 'compared')
  return body
}

const read = async (payload: ApiResponse, input = query) => {
  const provider = createProvider({ send: () => Response.json(payload) })
  return (await compare(input, provider)).outcome
}

test('a change across New Year is distinct from time elapsed between reports', async () => {
  for (const [before, after, change, direction, waits] of [
    ['2026-12', '2027-01', 1, 'later', [11, 11]],
    ['2027-01', '2026-12', -1, 'earlier', [12, 10]],
    ['2027-01', '2027-01', 0, 'unchanged', [12, 11]],
  ] as const) {
    const pair = await published()
    Object.assign(pair.previous, { p20_month: null, p50_month: before, p80_month: null, remaining_months: waits[0] })
    Object.assign(pair.current, { p20_month: null, p50_month: after, p80_month: null, remaining_months: waits[1] })
    pair.change_months = change
    pair.direction = direction
    const result = await read(pair)
    assert.equal(result.status, 'compared')
    assert.equal(result.direction, direction)
    assert.equal(result.changeMonths, change)
    assert.deepEqual([result.previousRemainingMonths, result.currentRemainingMonths], waits)

    pair.current.remaining_months = waits[1] + 1
    const invalid = await read(pair)
    assert.equal(invalid.status, 'unavailable')
    assert.equal(invalid.reason, 'invalid_response')
  }
})

test('a leap-year report closes at midnight on 1 March in Japan', async () => {
  const pair = await published()
  const dates = JSON.stringify(pair).replaceAll('2026-', '2024-').replaceAll('2025-', '2023-')
  const earlier = apiResponse.parse(JSON.parse(dates))
  assert.equal(earlier.status, 'compared')
  const input = { ...query, submitted: '2023-02', report: '2024-02' }
  earlier.current.provenance.generated_at = '2024-03-01T00:00:00+09:00'
  assert.equal((await read(earlier, input)).status, 'compared')

  earlier.current.provenance.generated_at = '2024-02-29T14:59:59.999999Z'
  const premature = await read(earlier, input)
  assert.equal(premature.status, 'unavailable')
  assert.equal(premature.reason, 'invalid_response')
})

test('publication and generation can coincide across offsets, but cannot be reversed by a microsecond', async () => {
  const pair = await published()
  pair.current.provenance.published_at = '2027-01-01T00:00:00.123000+09:00'
  pair.current.provenance.generated_at = '2026-12-31T15:00:00.123Z'
  assert.equal((await read(pair)).status, 'compared')
  pair.current.provenance.generated_at = '2026-12-31T15:00:00.123001Z'
  const reversed = await read(pair)
  assert.equal(reversed.status, 'unavailable')
  assert.equal(reversed.reason, 'invalid_response')
})

test('latest reports cannot claim staleness once their month starts in Japan', async () => {
  const start = Date.parse('2026-01-31T15:00:00Z')
  const input = { ...group, timing: 'late' }
  const at = (now: number) => compare(input, createProvider({
    live: true, now: () => now,
    send: request => demoResponse(new URL(request.url)),
  }))
  const before = (await at(start - 1)).outcome
  assert.equal(before.status, 'unavailable')
  assert.equal(before.reason, 'stale_evidence')
  const after = (await at(start)).outcome
  assert.equal(after.status, 'unavailable')
  assert.equal(after.reason, 'invalid_response')
})

test('the demo keeps leading zeroes on the earliest comparable reporting pair', async () => {
  const result = await compare({ ...group, submitted: '0001-01', report: '0001-02' },
    createProvider({ send: syntheticResponse }))
  assert.equal(result.outcome.status, 'unavailable')
  assert.equal(result.outcome.reason, 'missing_current_report')
  assert.equal(result.outcome.previousReport, '0001-01')
  assert.equal(result.outcome.currentReport, '0001-02')
})
