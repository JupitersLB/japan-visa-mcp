import { withClient } from '../src/client.ts'
import { ask } from '../src/ask.ts'
import { cases } from './cases.ts'

const args = process.argv.slice(2)
const inputs = args.length ? [JSON.parse(args[0])] : cases
  .filter(({ name }) => [
    'later', 'unchanged', 'reconstructed only', 'version fallback', 'published unavailable',
    'cleared', 'no prior', 'different methods', 'missing year',
  ].includes(name))
  .map(({ input }) => input)

await withClient(async (client) => {
  for (const input of inputs) {
    const result = await ask(client, input)
    console.log(result.content[0].text)
    if (args.length) console.log(JSON.stringify(result.structuredContent, null, 2))
  }
})
