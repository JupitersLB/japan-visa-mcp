import { McpServer } from '@modelcontextprotocol/server'
import { compare, type Provider } from '../comparison/compare.ts'
import { bureaus, categories, inputSchema } from '../comparison/question.ts'
import { outputSchema } from '../comparison/result.ts'
import { describe } from './describe.ts'
import { serverName, toolName, version } from './protocol.ts'

export const createServer = (provider: Provider) => {
  const { live } = provider
  const server = new McpServer({ name: serverName, version }, {
    maxToolInputElements: Object.keys(inputSchema.shape).length,
  })
  const mode = live
    ? 'Read live Japan Visa Predictions group estimates. This sends the selected group and dates ' +
      'to www.jpvisapredict.com. Choose a bureau (' + bureaus.join(', ') + ') and category (' +
      categories.join(', ') + '). '
    : 'Compare offline synthetic examples for bureau Tokyo and category permanent-residence. '
  server.registerTool(toolName, {
    description: mode + 'Use submitted in YYYY-MM. Omit it if the year is unknown. ' +
      'Timing is early, mid (default) or late. Report is YYYY-MM (default latest) compared with ' +
      'the preceding calendar month. Basis is published, reconstructed or auto (default, prefers ' +
      'published pairs). Reconstructed estimates may reflect corrections. No individual case data.',
    inputSchema,
    outputSchema,
    annotations: { readOnlyHint: true, openWorldHint: live },
  }, async input => {
    const structuredContent = await compare(input, provider)
    return { structuredContent, content: [{ type: 'text', text: describe(structuredContent) }] }
  })
  return server
}
