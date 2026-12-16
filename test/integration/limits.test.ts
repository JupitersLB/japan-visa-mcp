import assert from 'node:assert/strict'
import { test } from 'node:test'
import { compare } from '../../src/comparison/compare.ts'
import type { ToolResult } from '../../src/comparison/result.ts'
import { syntheticResponse } from '../../src/demo/transport.ts'
import { describe } from '../../src/mcp/describe.ts'
import { createProvider } from '../../src/predictions/provider.ts'

const question = {
  bureau: 'Tokyo', category: 'permanent-residence', submitted: '2025-02', report: '2025-09',
}

const expectUnavailable = ({ outcome }: ToolResult, reason: string) => {
  assert.equal(outcome.status, 'unavailable')
  assert.equal(outcome.reason, reason)
  assert.ok(!('changeMonths' in outcome))
  assert.ok(!('direction' in outcome))
}

test('two active live reads share capacity, rejected work is never queued and errors free a slot', async () => {
  const pending: PromiseWithResolvers<Response>[] = []
  const provider = createProvider({
    live: true,
    send: () => {
      const request = Promise.withResolvers<Response>()
      pending.push(request)
      return request.promise
    },
  })
  const first = compare(question, provider)
  const second = compare({ ...question, bureau: 'Osaka' }, provider)
  const third = compare(question, provider)
  assert.equal(pending.length, 2)
  const busy = await third
  expectUnavailable(busy, 'busy')
  assert.match(describe(busy), /already in progress/)

  pending[0].reject(new Error('private failure'))
  expectUnavailable(await first, 'provider_error')
  assert.equal(pending.length, 2)
  const next = compare(question, provider)
  assert.equal(pending.length, 3)
  pending[1].resolve(Response.json({}))
  pending[2].resolve(new Response(null, { status: 503 }))
  expectUnavailable(await second, 'invalid_response')
  expectUnavailable(await next, 'provider_error')
  assert.equal(pending.length, 3)
})

test('live slots stay occupied through response decoding', async () => {
  const { promise: body, resolve: finish } = Promise.withResolvers<unknown>()
  let reads = 0
  const provider = createProvider({
    live: true,
    send: () => ({
      status: 200,
      json: () => {
        reads++
        return body
      },
    }),
  })
  const active = [compare(question, provider), compare(question, provider)]
  await Promise.resolve()
  assert.equal(reads, 2)
  const extra = compare(question, provider)
  finish({})
  expectUnavailable(await extra, 'busy')
  await Promise.all(active)
  assert.equal(reads, 2)
})

test('the rolling minute counts failed starts, excludes local rejections and expires one start at a time', async () => {
  let elapsed = 0
  const starts: number[] = []
  const provider = createProvider({
    live: true,
    elapsed: () => elapsed,
    send: () => {
      starts.push(elapsed)
      throw new Error('transport unavailable')
    },
  })
  for (const patch of [{ submitted: 'Feb' }, { timing: 'unknown' }, { bureau: 'x'.repeat(1000) }]) {
    await compare({ ...question, ...patch }, provider)
  }
  assert.deepEqual(starts, [])
  for (let i = 0; i < 12; i++) {
    elapsed = i * 1000
    expectUnavailable(await compare(question, provider), 'provider_error')
  }
  elapsed = 59_999
  const limited = await compare({ ...question, basis: 'published' }, provider)
  expectUnavailable(limited, 'rate_limited')
  assert.match(describe(limited), /minute/)
  assert.equal(starts.length, 12)

  elapsed = 60_000
  expectUnavailable(await compare(question, provider), 'provider_error')
  expectUnavailable(await compare(question, provider), 'rate_limited')
  elapsed = 61_000
  expectUnavailable(await compare(question, provider), 'provider_error')
  assert.deepEqual(starts.slice(12), [60_000, 61_000])
})

test('offline examples can run through the whole corpus without a live budget', async () => {
  const provider = createProvider({ send: syntheticResponse })
  const answers = await Promise.all(Array.from({ length: 26 }, () => compare(question, provider)))
  assert.ok(answers.every(answer => answer.outcome.status === 'compared'))
})
