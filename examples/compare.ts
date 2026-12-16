import { ask, serverTransport, withClient } from '../src/mcp/client.ts'
import { cases } from './cases.ts'

const demoCases = new Set([
  'later', 'unchanged', 'reconstructed only', 'version fallback', 'published unavailable',
  'cleared', 'no prior', 'different methods', 'missing year',
])

const questions = (mode: string, args: string[]): Record<string, unknown>[] | null => {
  if (mode === 'demo' && args.length === 0) {
    return cases.filter(({ name }) => demoCases.has(name)).map(({ input }) => input)
  }
  if (!['demo', 'live'].includes(mode) || args.length !== 1) return null
  if (Buffer.byteLength(args[0]) > 4096) return null
  try {
    const question: unknown = JSON.parse(args[0])
    if (!question || typeof question !== 'object' || Array.isArray(question)) return null
    return [{ ...question }]
  } catch {
    return null
  }
}

const [mode, ...args] = process.argv.slice(2)
const inputs = questions(mode, args)
const live = mode === 'live'

if (!inputs) {
  console.error('Pass one JSON question. See the examples in README.md.')
  process.exitCode = 1
} else {
  try {
    await withClient(async client => {
      for (const input of inputs) {
        const { content, structuredContent } = await ask(client, input)
        console.log(content[0].text)
        if (args.length) console.log(JSON.stringify(structuredContent, null, 2))
        const { outcome } = structuredContent
        if (live && outcome.status === 'unavailable' &&
            ['provider_error', 'invalid_response'].includes(outcome.reason)) {
          process.exitCode = 1
        }
      }
    }, serverTransport({ live }))
  } catch {
    // SDK errors may contain the original arguments.
    console.error('Could not run the comparison. Check the question and setup in README.md.')
    process.exitCode = 1
  }
}
