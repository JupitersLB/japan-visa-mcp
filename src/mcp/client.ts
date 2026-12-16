import { fileURLToPath } from 'node:url'
import { Client } from '@modelcontextprotocol/client'
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio'
import { outputSchema } from '../comparison/result.ts'
import { toolName, version } from './protocol.ts'

type Tools = Awaited<ReturnType<Client['listTools']>>['tools']

export const serverTransport = ({ live = false } = {}) => {
  const script = fileURLToPath(new URL('../server.ts', import.meta.url))
  return new StdioClientTransport({
    command: process.execPath,
    args: live ? [script, '--live'] : [script],
  })
}

export const withClient = async <T>(
  run: (client: Client, tools: Tools) => Promise<T>,
  transport: Parameters<Client['connect']>[0] = serverTransport(),
) => {
  const client = new Client({ name: 'japan-visa-example', version })
  try {
    await client.connect(transport)
    // Discovery also loads the declared output schemas into the SDK validator.
    const { tools } = await client.listTools()
    return await run(client, tools)
  } finally {
    await client.close()
  }
}

export const ask = async (client: Pick<Client, 'callTool'>, input: Record<string, unknown>) => {
  const result = await client.callTool({ name: toolName, arguments: input })
  if (result.isError) throw new Error('The comparison tool rejected the question.')
  const first = result.content[0]
  if (first?.type !== 'text') throw new Error('The comparison tool returned no explanation.')
  return { ...result, content: [first], structuredContent: outputSchema.parse(result.structuredContent) }
}
