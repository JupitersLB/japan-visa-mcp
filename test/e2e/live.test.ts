import assert from 'node:assert/strict'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio'
import { ask, withClient } from '../../src/mcp/client.ts'

test('live stdio clarifies the year, then reports missing published history without a demo fallback', async () => {
  const service = new URL('../support/live-service.ts', import.meta.url)
  const server = fileURLToPath(new URL('../../src/server.ts', import.meta.url))
  const transport = new StdioClientTransport({
    command: process.execPath,
    args: ['--import', service.href, server, '--live'],
  })
  const group = { bureau: 'Tokyo', category: 'permanent-residence', report: '2025-09', basis: 'published' }
  await withClient(async (client, tools) => {
    assert.equal(tools.length, 1)
    assert.equal(tools[0].annotations?.openWorldHint, true)
    assert.equal(tools[0].annotations?.readOnlyHint, true)
    assert.match(tools[0].description ?? '', /www\.jpvisapredict\.com/)

    const unclear = await ask(client, { ...group, submitted: 'February' })
    assert.equal(unclear.structuredContent.outcome.status, 'clarification')
    assert.match(unclear.content[0].text, /year and month/)

    const { structuredContent, content } = await ask(client, { ...group, submitted: '2025-02' })
    const { outcome, source } = structuredContent
    assert.match(source, /Japan Visa Predictions \(live\)/)
    assert.equal(outcome.status, 'unavailable')
    assert.equal(outcome.reason, 'missing_published_history')
    assert.equal(outcome.affectedReport, '2025-08')
    assert.ok(!('changeMonths' in outcome))
    assert.ok(!('direction' in outcome))
    assert.match(content[0].text, /published estimate is missing/)
    assert.doesNotMatch(content[0].text, /synthetic|reconstructed|unchanged/i)
  }, transport)
})
