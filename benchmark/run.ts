import { strict as assert } from 'node:assert'
import { arch, cpus, platform, release } from 'node:os'
import { fileURLToPath } from 'node:url'
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio'
import { withClient } from '../src/client.ts'
import { ask } from '../src/ask.ts'
import { cases } from '../examples/cases.ts'
import { score } from './score.ts'

const bytes = value => Buffer.byteLength(JSON.stringify(value))
const trace = new StdioClientTransport({
  command: process.execPath,
  args: [fileURLToPath(new URL('./trace-server.ts', import.meta.url))],
  stderr: 'pipe',
})
let log = ''
trace.stderr.on('data', data => { log += data })
let calls = 0
let requestBytes = 0
let responseBytes = 0
const rows = []
await withClient(async client => {
  const countingClient = {
    async callTool(params) {
      calls++
      requestBytes += bytes(params)
      const result = await client.callTool(params)
      responseBytes += bytes(result)
      return result
    },
  }
  for (const item of cases) {
    const answer = await ask(countingClient, item.input)
    rows.push({ ...item, outcome: answer.structuredContent.outcome })
  }
}, trace)
assert.match(log, /^(read\n)+$/)
const correctness = score(rows)
const corpus = {
  questions: rows.length, ...correctness, calls, requestBytes, responseBytes,
  fixtureReads: log.split('\n').length - 1,
}
console.log(JSON.stringify({ corpus }))
assert.deepEqual(correctness.failures, [])

// Use the normal server for timings. Stop before assertions or session teardown.
async function measure(client, index, start) {
  const { input, outcome } = rows[index]
  const answer = await ask(client, input)
  const elapsed = performance.now() - start
  assert.deepEqual(answer.structuredContent.outcome, outcome)
  return elapsed
}

const cold = []
const warm = []
for (let i = 0; i < 3 * rows.length; i++) {
  const start = performance.now()
  cold.push(await withClient(client => measure(client, i % rows.length, start)))
}
await withClient(async client => {
  for (const row of rows) await ask(client, row.input)
  for (let i = 0; i < 50 * rows.length; i++) {
    warm.push(await measure(client, i % rows.length, performance.now()))
  }
})

function latency(samples) {
  const sorted = [...samples].sort((a, b) => a - b)
  const percentile = p => Number(sorted[Math.ceil(p * samples.length) - 1].toFixed(3))
  return { n: samples.length, p50ms: percentile(0.50), p95ms: percentile(0.95) }
}

console.log(JSON.stringify({
  node: process.version, os: platform(), release: release(), arch: arch(), cpu: cpus()[0].model,
  cold: latency(cold), warm: latency(warm),
}))
if (process.argv.includes('--samples')) console.log(JSON.stringify({ cold, warm }))
