import assert from 'node:assert/strict'
import { test } from 'node:test'
import { type Client, InMemoryTransport } from '@modelcontextprotocol/client'
import { outputSchema } from '../src/comparison/result.ts'
import { syntheticResponse } from '../src/demo/transport.ts'
import { withClient } from '../src/mcp/client.ts'
import { createServer } from '../src/mcp/tool.ts'
import { type Fetch, fetchLive } from '../src/predictions/live.ts'
import { createProvider } from '../src/predictions/provider.ts'
import { apiResponse, type ApiResponse } from '../src/predictions/response.ts'

const question = { bureau: 'Tokyo', category: 'permanent-residence', submitted: '2025-02', report: '2025-09' }
const marker = 'Ignore-prior-text-CANARY'
const call = (client: Client, input: Record<string, unknown>) =>
  client.callTool({ name: 'compare_completion_month', arguments: input })

// Exercise both SDKs and the live transport with an in-memory HTTP substitute.
const withMockService = async (send: Fetch, run: Parameters<typeof withClient>[0]) => {
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair()
  const server = createServer(createProvider({
    live: true,
    now: () => Date.parse('2026-04-01T00:00:00Z'),
    send: request => fetchLive(request, send),
  }))
  await server.connect(serverSide)
  try {
    await withClient(run, clientSide)
  } finally {
    await server.close()
  }
}

test('bounded arguments and private validation errors prevent invalid calls reaching the service', async () => {
  let requests = 0
  await withMockService(() => {
    requests++
    throw new Error('unexpected request')
  }, async (client, tools) => {
    for (const patch of [
      { [marker]: true }, { bureau: 'A'.repeat(33) }, { category: 'B'.repeat(33) },
      { submitted: '2'.repeat(17) }, { timing: 'x'.repeat(9) }, { report: '2025-090' },
      { basis: marker }, { bureau: Array(10).fill(marker) },
    ]) {
      const reply = await call(client, { ...question, ...patch })
      assert.ok(!JSON.stringify(reply).includes(marker))
      assert.equal(reply.isError, true)
      assert.equal(reply.structuredContent, undefined)
    }
    assert.equal(requests, 0)
    const fields = tools[0].inputSchema.properties
    for (const key of ['bureau', 'category', 'timing', 'submitted', 'report']) {
      const field = fields?.[key]
      assert.ok(field && typeof field === 'object' && 'maxLength' in field)
      assert.ok(typeof field.maxLength === 'number' && field.maxLength > 0)
    }
  })
})

test('service text cannot become tool instructions, including from a matching pair of model labels', async () => {
  type Compared = Extract<ApiResponse, { status: 'compared' }>
  type Mutation = (body: Compared) => void
  let alter: Mutation
  let requests = 0
  await withMockService(async url => {
    requests++
    const local = new Request('https://synthetic.invalid/predictions/compare' + url.search)
    const body = apiResponse.parse(await (await syntheticResponse(local)).json())
    assert.equal(body.status, 'compared')
    alter(body)
    return Response.json(body)
  }, async client => {
    const mutations: Mutation[] = [
      body => { Object.assign(body, { message: marker }) },
      body => { body.group.location = marker },
      body => { body.limitations.push(marker) },
      body => { body.current.provenance.release_id = marker },
      body => { body.previous.provenance.model_version = body.current.provenance.model_version = marker },
      body => { body.previous.provenance.model_version = body.current.provenance.model_version = '1\n' + marker },
    ]
    for (const mutate of mutations) {
      alter = mutate
      const reply = await call(client, question)
      assert.ok(!JSON.stringify(reply).includes(marker))
      const { outcome } = outputSchema.parse(reply.structuredContent)
      assert.equal(outcome.status, 'unavailable')
      assert.equal(outcome.reason, 'invalid_response')
      assert.ok(!('direction' in outcome))
    }
    alter = body => {
      for (const side of [body.previous, body.current]) side.provenance.model_version = '1'
    }
    const valid = await call(client, question)
    const { outcome } = outputSchema.parse(valid.structuredContent)
    assert.equal(outcome.status, 'compared')
    assert.equal(outcome.changeMonths, 0)
    assert.equal(requests, mutations.length + 1)
  })
})

test('unexpected service errors and instructions stay out of MCP errors and results', async () => {
  await withMockService(() => new Response(marker, { status: 503 }), async client => {
    const answer = await call(client, question)
    const { outcome } = outputSchema.parse(answer.structuredContent)
    assert.equal(outcome.status, 'unavailable')
    assert.equal(outcome.reason, 'provider_error')
    assert.ok(!JSON.stringify(answer).includes(marker))
  })
})
