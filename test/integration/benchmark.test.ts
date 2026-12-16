import assert from 'node:assert/strict'
import { test } from 'node:test'
import { score } from '../../benchmark/score.ts'
import { cases } from '../../examples/cases.ts'
import { ask, withClient } from '../../src/mcp/client.ts'

test('the benchmark accepts the stdio corpus and detects swapped or misleading answers', async () => {
  await withClient(async client => {
    const rows = []
    for (const item of cases) {
      const { structuredContent } = await ask(client, item.input)
      rows.push({ ...item, outcome: structuredContent.outcome })
    }
    assert.deepEqual(score(rows), {
      correctMovements: 6, correctUnchanged: 3, justifiedAbstentions: 17,
      falseChanges: 0, missedChanges: 0, unsupportedComparisons: 0, failures: [],
    })

    const byName = new Map(rows.map(row => [row.name, row]))
    const example = (name: string) => byName.get(name) ?? assert.fail('Missing example ' + name)
    const swap = (expected: string, received: string) => ({
      ...example(expected), outcome: example(received).outcome,
    })
    const fallback = example('archive fallback')
    const missing = example('no prior')
    assert.equal(fallback.outcome.status, 'compared')
    assert.equal(missing.outcome.status, 'unavailable')
    const corrupted = score([
      swap('unchanged', 'later'),
      swap('earlier', 'unchanged'),
      swap('new year', 'no prior'),
      swap('later', 'earlier'),
      swap('different methods', 'unchanged'),
      swap('stale', 'no prior'),
      missing,
      { ...missing, name: 'stray direction', outcome: { ...missing.outcome, direction: 'earlier' } },
      { ...fallback, name: 'silent fallback', outcome: { ...fallback.outcome, fallbackReason: null } },
      { ...fallback, name: 'wrong basis', outcome: { ...fallback.outcome, resolvedBasis: 'published' } },
    ])
    assert.deepEqual(corrupted, {
      correctMovements: 0, correctUnchanged: 0, justifiedAbstentions: 1,
      falseChanges: 1, missedChanges: 2, unsupportedComparisons: 2,
      failures: [
        'unchanged', 'earlier', 'new year', 'later', 'different methods', 'stale',
        'stray direction', 'silent fallback', 'wrong basis',
      ],
    })
  })
})
