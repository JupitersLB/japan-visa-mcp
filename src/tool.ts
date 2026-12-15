import { McpServer } from '@modelcontextprotocol/server'
import { compare, inputSchema, outputSchema } from './comparison.ts'
import { describe } from './describe.ts'

export function createServer(readReport) {
  const server = new McpServer({ name: 'japan-visa-mcp', version: '0.1.0' })
  server.registerTool('compare_completion_month', {
    description: 'Compare synthetic completion estimates for a Tokyo permanent residence group. ' +
      'Use bureau "Tokyo", category "permanent-residence", submitted and report in YYYY-MM, ' +
      'and timing "early", "mid" or "late". The prior cutoff is the month before report. ' +
      'Omit submitted if the year is unknown. No individual case data.',
    inputSchema,
    outputSchema,
    annotations: { readOnlyHint: true, openWorldHint: false },
  }, async input => {
    const structuredContent = await compare(input, readReport)
    return { structuredContent, content: [{ type: 'text', text: describe(structuredContent) }] }
  })
  return server
}
