import assert from 'node:assert/strict'
import { test } from 'node:test'
import { compare } from '../src/comparison/compare.ts'
import { syntheticResponse } from '../src/demo/transport.ts'
import { ask, serverTransport, withClient } from '../src/mcp/client.ts'
import { describe } from '../src/mcp/describe.ts'
import type { Send } from '../src/predictions/client.ts'
import { fetchLive } from '../src/predictions/live.ts'
import { createProvider } from '../src/predictions/provider.ts'
import { apiResponse, type ApiResponse } from '../src/predictions/response.ts'

const endpoint = 'https://www.jpvisapredict.com/api/predictions/compare'
const question = { bureau: 'Tokyo', category: 'permanent-residence', submitted: '2025-02' }

const compareLive = (input: unknown, send: Send, now?: () => number) => {
  return compare(input, createProvider({ live: true, send, now }))
}

// A controlled substitute for the HTTPS response. No network traffic in the suite.
const fixture = async (url: URL) => {
  return syntheticResponse(new Request('https://synthetic.invalid/predictions/compare' + url.search))
}

test('live selects the public route once with no default month, timing or credential', async () => {
  // Keep the synthetic February 2026 report within the live freshness window.
  const now = () => Date.parse('2026-04-15T12:00:00Z')
  const reads: { url: URL, options: RequestInit }[] = []
  const result = await compareLive(question, request => fetchLive(request, async (url, options) => {
    reads.push({ url, options })
    return fixture(url)
  }), now)
  assert.equal(reads.length, 1)
  const [{ url, options }] = reads
  assert.equal(url.origin + url.pathname, endpoint)
  assert.deepEqual([...url.searchParams.keys()].sort(), ['application_type', 'basis', 'location', 'submitted_from'])
  assert.deepEqual(Object.fromEntries(url.searchParams), {
    location: 'tokyo', application_type: 'permanent_residence', submitted_from: '2025-02', basis: 'auto',
  })
  assert.equal(options.method, 'GET')
  assert.equal(options.redirect, 'error')
  assert.equal(options.credentials, 'omit')
  assert.deepEqual(options.headers, { accept: 'application/json' })
  assert.ok(options.signal instanceof AbortSignal)
  assert.equal(result.outcome.status, 'compared')
  assert.equal(result.outcome.current.provenance.kind, 'live')
  assert.equal(result.outcome.timingDefaulted, true)
  assert.match(describe(result), /published snapshots/i)
  assert.doesNotMatch(describe(result), /synthetic|simulated/i)
})

test('an omitted live cutoff expires at the start of the fourth month in Japan', async () => {
  const boundary = Date.parse('2026-06-01T00:00:00+09:00')
  const send: Send = request => fixture(new URL(request.url))
  const before = await compareLive(question, send, () => boundary - 1)
  const after = await compareLive(question, send, () => boundary)
  assert.equal(before.outcome.status, 'compared')
  assert.equal(after.outcome.status, 'unavailable')
  assert.equal(after.outcome.reason, 'invalid_response')
  assert.ok(!('changeMonths' in after.outcome))
})

test('live evidence must already exist when the client receives it, even at an explicit cutoff', async () => {
  const now = () => Date.parse('2026-04-01T00:00:00Z')
  const future = '2026-04-01T09:00:00.001+09:00'
  type Compared = Extract<ApiResponse, { status: 'compared' }>
  const mutations: [string, (body: Compared) => void][] = [
    ['reconstructed', body => {
      body.previous.provenance.generated_at = future
      body.current.provenance.generated_at = future
    }],
    ['published', body => { body.previous.provenance.published_at = future }],
    ['published', body => { body.current.provenance.published_at = future }],
  ]
  for (const [basis, mutate] of mutations) {
    const input = { ...question, report: '2026-02', basis }
    const answer = await compareLive(input, async request => {
      const response = await fixture(new URL(request.url))
      const body = apiResponse.parse(await response.json())
      assert.equal(body.status, 'compared')
      mutate(body)
      return Response.json(body)
    }, now)
    assert.equal(answer.outcome.status, 'unavailable')
    assert.equal(answer.outcome.reason, 'invalid_response', String(mutate))
    assert.ok(!('direction' in answer.outcome))
    assert.ok(!('changeMonths' in answer.outcome))
  }
})

test('the live clock can coincide with publication at millisecond precision', async () => {
  const input = { ...question, report: '2026-02', basis: 'published' }
  const now = () => Date.parse('2026-03-10T10:00:00Z')
  const answer = await compareLive(input, request => fixture(new URL(request.url)), now)
  assert.equal(answer.outcome.status, 'compared')
  assert.equal(answer.outcome.current.provenance.publishedAt, '2026-03-10T10:00:00Z')
})

test('live maps named groups and preserves explicit historical inputs', async () => {
  const calls: Record<string, string>[] = []
  const result = await compareLive({
    ...question, bureau: 'Chubu Airport', category: 'status-change',
    timing: 'late', report: '2025-09', basis: 'reconstructed',
  }, async request => {
    calls.push(Object.fromEntries(new URL(request.url).searchParams))
    return new Response(null, { status: 503 })
  })
  assert.deepEqual(calls, [{
    location: 'chubu_airport', application_type: 'status_change', submitted_from: '2025-02',
    submission_timing: 'late', reporting_month: '2025-09', basis: 'reconstructed',
  }])
  assert.match(describe(result), /Chubu Airport status change group/)
  assert.equal(result.outcome.status, 'unavailable')
  assert.equal(result.outcome.reason, 'provider_error')
})

test('untrusted values and incomplete dates never trigger live requests', async () => {
  let calls = 0
  for (const patch of [
    { submitted: 'Feb' }, { submitted: '2025-2' }, { report: '2026-13' }, { timing: 'mid&report=1' },
    { bureau: 'Tokyo?x=y' }, { category: 'other' }, { url: 'https://elsewhere.invalid/' },
  ]) {
    const answer = await compareLive({ ...question, ...patch }, () => {
      calls++
      throw new Error('unexpected lookup')
    })
    assert.notEqual(answer.outcome.status, 'compared')
    assert.ok(!('direction' in answer.outcome))
  }
  assert.equal(calls, 0)
})

test('live transport only permits GET requests to the fixed comparison path', async () => {
  let sent = 0
  for (const request of [
    new Request('https://www.jpvisapredict.com/other'), new Request(endpoint.replace('https:', 'http:')),
    new Request('https://example.invalid/api/predictions/compare'), new Request(endpoint, { method: 'POST' }),
  ]) await assert.rejects(() => fetchLive(request, () => {
    sent++
    throw new Error('unexpected request')
  }))
  assert.equal(sent, 0)
})

test('malformed, oversized, redirected, failed or timed out live calls fail closed', async () => {
  const json = { headers: { 'content-type': 'application/json; charset=utf-8' } }
  for (const [answer, reason] of [
    [() => new Response('private details', json), 'invalid_response'],
    [() => new Response('private details'), 'provider_error'],
    [() => Response.redirect('https://elsewhere.invalid/'), 'provider_error'],
    [() => new Response('private details', { status: 429 }), 'provider_error'],
    [() => { throw new DOMException('private details', 'TimeoutError') }, 'provider_error'],
    [() => new Response(new ReadableStream({
      start: (controller) => {
        controller.enqueue(new Uint8Array(65536))
        controller.enqueue(new Uint8Array(1))
        controller.close()
      },
    }), json), 'provider_error'],
  ] as const) {
    let calls = 0
    const result = await compareLive(question, request => fetchLive(request, () => {
      calls++
      return answer()
    }))
    assert.equal(calls, 1)
    assert.equal(result.outcome.status, 'unavailable')
    assert.equal(result.outcome.reason, reason)
    assert.ok(!('changeMonths' in result.outcome))
    assert.doesNotMatch(JSON.stringify(result), /private details|synthetic|elsewhere/i)
  }
})

test('live stdio advertises network use and asks for the year before fetching', { timeout: 10000 }, async () => {
  await withClient(async (client, tools) => {
    assert.equal(tools.length, 1)
    assert.equal(tools[0].annotations?.openWorldHint, true)
    assert.equal(tools[0].annotations?.readOnlyHint, true)
    assert.match(tools[0].description ?? '', /www\.jpvisapredict\.com/)
    const response = await ask(client, { ...question, submitted: 'February' })
    assert.equal(response.structuredContent.outcome.status, 'clarification')
    assert.match(response.content[0].text, /year and month/)
  }, serverTransport({ live: true }))
})
