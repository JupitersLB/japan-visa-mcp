import assert from 'node:assert/strict'
import { test } from 'node:test'
import { cases } from '../../examples/cases.ts'
import { ask, withClient } from '../../src/mcp/client.ts'

test('discover and call the read-only comparison over stdio', { timeout: 15000 }, async t => {
  await withClient(async (client, tools) => {
    assert.deepEqual(tools.map(tool => tool.name), ['compare_completion_month'])
    assert.equal(tools[0].annotations?.readOnlyHint, true)
    assert.equal(tools[0].annotations?.openWorldHint, false)
    assert.equal(tools[0].inputSchema.additionalProperties, false)
    const properties = tools[0].outputSchema?.properties
    assert.ok(properties && typeof properties === 'object' && 'outcome' in properties)

    for (const { name, input, expected } of cases) {
      await t.test(name, async () => {
        const { structuredContent, content } = await ask(client, input)
        const { source, outcome } = structuredContent
        const text = content[0].text
        assert.match(source, /Synthetic.*Japan Visa Predictions/)
        assert.ok(text.includes(source))
        assert.match(text, /group/i)
        if ('reason' in expected) {
          assert.equal(outcome.status, expected.reason === 'submission_required' ? 'clarification' : 'unavailable')
          assert.equal(outcome.reason, expected.reason)
          if (name === 'incomplete') {
            assert.equal(outcome.status, 'unavailable')
            assert.ok(outcome.previous)
            assert.equal(outcome.previous.reason, 'incomplete_evidence')
            assert.equal(outcome.previous.completionMonth, null)
          }
          assert.ok(text.includes(outcome.message))
          assert.ok(!('changeMonths' in outcome))
          assert.ok(!('direction' in outcome))
          if (name === 'cleared') {
            assert.equal(outcome.status, 'unavailable')
            assert.equal(outcome.clearanceMonth, '2025-08')
            assert.equal(outcome.affectedReport, '2025-08')
            assert.match(text, /modelled group queue/)
          }
          assert.doesNotMatch(text, /months? (earlier|later)|unchanged/)
          return
        }
        assert.equal(outcome.status, 'compared')
        assert.ok(outcome.limitations.includes('group_estimate_only'))
        assert.equal(outcome.limitations.includes('reconstruction_only'), expected.basis === 'reconstructed')
        assert.equal(outcome.changeMonths, expected.change)
        assert.deepEqual([outcome.previousRemainingMonths, outcome.currentRemainingMonths], expected.waits)
        assert.deepEqual([outcome.previous.completionMonth, outcome.current.completionMonth], expected.months)
        assert.equal(outcome.current.report, expected.report ?? input.report)
        assert.equal(outcome.requestedBasis, input.basis ?? 'auto')
        assert.equal(outcome.resolvedBasis, expected.basis ?? 'published')
        assert.equal(outcome.fallbackReason, expected.fallback ?? null)
        assert.equal(outcome.timingDefaulted, input.timing === undefined)
        assert.equal(outcome.direction, expected.change === 0 ? 'unchanged' : expected.change > 0 ? 'later' : 'earlier')
        if (expected.basis === 'reconstructed') {
          assert.match(text, /reconstructed.*corrections/)
          assert.doesNotMatch(text, /Simulated published estimates/)
          if (expected.fallback === 'incompatible_model_versions') assert.match(text, /versions differ/)
          if (expected.fallback === 'missing_published_history') assert.match(text, /published estimate is missing/)
        } else {
          assert.match(text, /Simulated published estimates/)
        }
        assert.ok(text.includes(expected.waits.join(' → ')))
        assert.match(text, expected.change === 0 ? /unchanged/ : expected.change > 0 ? /later/ : /earlier/)
        for (const snapshot of [outcome.previous, outcome.current]) {
          assert.ok(text.includes(snapshot.report))
          assert.ok(snapshot.completionMonth && text.includes(snapshot.completionMonth))
          assert.ok(text.includes(snapshot.method.id))
          assert.equal(snapshot.provenance.kind, 'synthetic')
          assert.equal(snapshot.method.id, 'M7')
          assert.equal(snapshot.observed?.scope, 'location_application_type')
          assert.equal(snapshot.provenance.basis, outcome.resolvedBasis)
          assert.ok(snapshot.provenance.generatedAt)
          if (expected.basis === 'reconstructed') {
            assert.equal(snapshot.provenance.publishedAt, null)
            assert.equal(snapshot.provenance.releaseId, null)
            assert.equal(snapshot.provenance.datasetRevision, outcome.previous.provenance.datasetRevision)
            assert.equal(snapshot.provenance.releaseRevision, null)
          } else {
            assert.ok(snapshot.provenance.publishedAt)
            assert.ok(snapshot.provenance.releaseId)
            assert.match(snapshot.provenance.releaseId, /^[a-f0-9]{64}$/)
            assert.notEqual(outcome.previous.provenance.releaseId, outcome.current.provenance.releaseId)
            assert.equal(snapshot.provenance.releaseRevision, 1)
          }
        }
        if (name === 'unchanged') {
          assert.equal(outcome.previous.observed?.completed, 57)
          assert.equal(outcome.current.observed?.completed, 82)
          assert.deepEqual(outcome.current.band, { p20: '2025-10', p80: '2025-12' })
          assert.match(text, /57 → 82/)
        }
      })
    }

    const abbreviated = await ask(client, { bureau: 'Tokyo', category: 'permanent-residence', submitted: 'Feb' })
    assert.equal(abbreviated.structuredContent.outcome.status, 'clarification')
    assert.match(abbreviated.content[0].text, /year and month/)

    const malformed = await client.callTool({ name: tools[0].name, arguments: {} })
    assert.equal(malformed.isError, true)
    assert.equal(malformed.structuredContent, undefined)
  })
})
