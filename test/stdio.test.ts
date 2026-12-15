import assert from 'node:assert/strict'
import { test } from 'node:test'
import { cases } from '../examples/cases.ts'
import { ask } from '../src/ask.ts'
import { withClient } from '../src/client.ts'

test('discover and call the read-only comparison over stdio', { timeout: 15000 }, async t => {
  await withClient(async (client, tools) => {
    assert.deepEqual(tools.map(tool => tool.name), ['compare_completion_month'])
    assert.equal(tools[0].annotations.readOnlyHint, true)
    assert.equal(tools[0].annotations.openWorldHint, false)
    assert.equal(tools[0].inputSchema.additionalProperties, false)
    assert.ok(tools[0].outputSchema.properties.outcome)

    for (const { name, input, expected } of cases) {
      await t.test(name, async () => {
        const { structuredContent, content } = await ask(client, input)
        const { source, outcome } = structuredContent
        const text = content[0].text
        assert.match(source, /Synthetic.*Japan Visa Predictions/)
        assert.ok(text.includes(source))
        assert.match(text, /group/i)
        if (expected.reason) {
          assert.equal(outcome.status, expected.reason === 'submission_required' ? 'clarification' : 'unavailable')
          assert.equal(outcome.reason, expected.reason)
          assert.ok(text.includes(outcome.message))
          assert.ok(!('changeMonths' in outcome))
          assert.doesNotMatch(text, /months? (earlier|later)|unchanged/)
          return
        }
        assert.equal(outcome.status, 'compared')
        assert.equal(outcome.changeMonths, expected.change)
        assert.deepEqual([outcome.previousRemainingMonths, outcome.currentRemainingMonths], expected.waits)
        assert.deepEqual([outcome.previous.completionMonth, outcome.current.completionMonth], expected.months)
        assert.equal(outcome.current.report, input.report)
        assert.ok(text.includes(expected.waits.join(' → ')))
        assert.match(text, expected.change === 0 ? /unchanged/ : expected.change > 0 ? /later/ : /earlier/)
        for (const snapshot of [outcome.previous, outcome.current]) {
          assert.ok(text.includes(snapshot.report))
          assert.ok(text.includes(snapshot.completionMonth))
          assert.ok(text.includes(snapshot.method.id))
          assert.equal(snapshot.provenance.kind, 'synthetic')
        }
        if (name === 'unchanged') {
          assert.equal(outcome.previous.observed.completed, 57)
          assert.equal(outcome.current.observed.completed, 82)
          assert.deepEqual(outcome.current.band, { p20: '2025-10', p80: '2025-12' })
          assert.match(text, /57 → 82/)
        }
      })
    }

    const malformed = await client.callTool({ name: tools[0].name, arguments: {} })
    assert.equal(malformed.isError, true)
    assert.equal(malformed.structuredContent, undefined)
  })
})
