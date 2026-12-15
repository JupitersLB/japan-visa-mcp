import { serverTransport, withClient } from '../src/client.ts'
import { ask } from '../src/ask.ts'

let input
try {
  if (process.argv.length !== 3) throw new Error()
  input = JSON.parse(process.argv[2])
} catch {
  console.error('Pass one JSON question. See the live example in README.md.')
  process.exit(1)
}

await withClient(async client => {
  const result = await ask(client, input)
  console.log(result.content[0].text)
  console.log(JSON.stringify(result.structuredContent, null, 2))
  if (['provider_error', 'invalid_response'].includes(result.structuredContent.outcome.reason)) {
    process.exitCode = 1
  }
}, serverTransport({ live: true }))
