import { McpServer } from '@modelcontextprotocol/server'
import { compare, inputSchema, outputSchema } from './comparison.ts'
import { describe } from './describe.ts'

export function createServer(fetchResponse) {
  const server = new McpServer({ name: 'japan-visa-mcp', version: '0.1.0' })
  server.registerTool('compare_completion_month', {
    description: 'Compare synthetic completion estimates for a Tokyo permanent residence group. ' +
      'Use bureau "Tokyo", category "permanent-residence" and submitted in YYYY-MM. ' +
      'Omit submitted if the year is unknown. Timing is early, mid (default) or late. ' +
      'Report is YYYY-MM (default latest) compared with the preceding calendar month. ' +
      'Basis is published, reconstructed or auto (default, prefers published pairs). ' +
      'Reconstructed estimates may reflect corrections. No individual case data.',
    inputSchema,
    outputSchema,
    annotations: { readOnlyHint: true, openWorldHint: false },
  }, async input => {
    const structuredContent = await compare(input, fetchResponse)
    return { structuredContent, content: [{ type: 'text', text: describe(structuredContent) }] }
  })
  return server
}
