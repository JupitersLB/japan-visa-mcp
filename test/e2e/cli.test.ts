import assert from 'node:assert/strict'
import { spawn, spawnSync } from 'node:child_process'
import { once } from 'node:events'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'

const run = (script: string, ...args: string[]) => {
  const file = fileURLToPath(new URL(script, import.meta.url))
  const result = spawnSync(process.execPath, [file, ...args], { encoding: 'utf8', timeout: 10_000 })
  assert.ifError(result.error)
  return result
}

const example = '../../examples/compare.ts'

test('only one JSON question can be submitted and rejected values stay out of errors', () => {
  for (const args of [
    ['demo', 'sensitive'], ['demo', '--live'], ['demo', '{"sensitive":"value"}'],
    ['live', ' '.repeat(4097) + '{}'], ['live'], ['live', 'null'], ['live', '[]'], ['live', '{}', 'sensitive'],
  ]) {
    const result = run(example, ...args)
    assert.equal(result.status, 1)
    assert.equal(result.stdout, '')
    assert.match(result.stderr, /README\.md/)
    assert.doesNotMatch(result.stderr, /sensitive|SyntaxError|\bat file:/)
  }
})

test('a single demo question prints the explanation and the validated JSON result', () => {
  const question = { bureau: 'Tokyo', category: 'permanent-residence', submitted: '2025-02', report: '2025-09' }
  const result = run(example, 'demo', JSON.stringify(question))
  assert.equal(result.status, 0)
  assert.equal(result.stderr, '')
  const [text, ...json] = result.stdout.split('\n')
  assert.match(text, /Synthetic.*unchanged/)
  assert.equal(JSON.parse(json.join('\n')).outcome.changeMonths, 0)
})

test('unknown server flags fail before stdio starts and leave stdout clean', () => {
  const result = run('../../src/server.ts', '--live', 'sensitive')
  assert.equal(result.status, 1)
  assert.equal(result.stdout, '')
  assert.match(result.stderr, /Usage/)
  assert.doesNotMatch(result.stderr, /sensitive/)
})

test('the server exits on an oversized frame even if the client keeps stdin open', async t => {
  const server = fileURLToPath(new URL('../../src/server.ts', import.meta.url))
  const child = spawn(process.execPath, [server], { timeout: 5000 })
  t.after(() => child.stdin.destroy())
  const closed = once(child, 'close')
  child.stdin.write(' '.repeat(128 * 1024 + 1))
  assert.deepEqual(await closed, [0, null])
})
