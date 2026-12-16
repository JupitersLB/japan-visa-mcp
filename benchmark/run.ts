import { strict as assert } from 'node:assert'
import { arch, cpus, platform, release } from 'node:os'
import { fileURLToPath } from 'node:url'
import type { Client } from '@modelcontextprotocol/client'
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio'
import { cases } from '../examples/cases.ts'
import type { Outcome } from '../src/comparison/result.ts'
import { ask, withClient } from '../src/mcp/client.ts'
import { score } from './score.ts'

type Row = (typeof cases)[number] & { outcome: Outcome }

const bytes = (value: unknown) => Buffer.byteLength(JSON.stringify(value))

const checkCorpus = async () => {
  const trace = new StdioClientTransport({
    command: process.execPath,
    args: [fileURLToPath(new URL('./trace-server.ts', import.meta.url))],
    stderr: 'pipe',
  })
  let log = ''
  assert.ok(trace.stderr)
  trace.stderr.on('data', data => { log += data })
  let calls = 0
  let requestBytes = 0
  let responseBytes = 0
  const rows: Row[] = []
  await withClient(async client => {
    const countingClient: Pick<Client, 'callTool'> = {
      callTool: async (params) => {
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
  return rows
}

// Use the normal server for timings. Stop before assertions or session teardown.
const measure = async (client: Client, { input, outcome }: Row, start: number) => {
  const answer = await ask(client, input)
  const elapsed = performance.now() - start
  assert.deepEqual(answer.structuredContent.outcome, outcome)
  return elapsed
}

const measureCold = async (rows: Row[]) => {
  const samples: number[] = []
  for (let pass = 0; pass < 3; pass++) {
    for (const row of rows) {
      const start = performance.now()
      samples.push(await withClient(client => measure(client, row, start)))
    }
  }
  return samples
}

const measureWarm = async (rows: Row[]) => {
  const samples: number[] = []
  await withClient(async client => {
    for (const row of rows) await ask(client, row.input)
    for (let pass = 0; pass < 50; pass++) {
      for (const row of rows) samples.push(await measure(client, row, performance.now()))
    }
  })
  return samples
}

const latency = (samples: number[]) => {
  const sorted = [...samples].sort((a, b) => a - b)
  const percentile = (p: number) => Number(sorted[Math.ceil(p * samples.length) - 1].toFixed(3))
  return { n: samples.length, p50ms: percentile(0.50), p95ms: percentile(0.95) }
}

const rows = await checkCorpus()
const cold = await measureCold(rows)
const warm = await measureWarm(rows)
console.log(JSON.stringify({
  node: process.version, os: platform(), release: release(), arch: arch(), cpu: cpus()[0].model,
  cold: latency(cold), warm: latency(warm),
}))
if (process.argv.includes('--samples')) console.log(JSON.stringify({ cold, warm }))
