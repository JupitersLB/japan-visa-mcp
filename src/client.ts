import { fileURLToPath } from 'node:url'
import { Client } from '@modelcontextprotocol/client'
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio'

export function serverTransport({ live = false } = {}) {
  const script = fileURLToPath(new URL('./server.ts', import.meta.url))
  return new StdioClientTransport({
    command: process.execPath,
    args: live ? [script, '--live'] : [script],
  })
}

export async function withClient(run, transport = serverTransport()) {
  const client = new Client({ name: 'japan-visa-example', version: '0.1.0' })
  try {
    await client.connect(transport)
    // Discovery also loads the declared output schemas into the SDK validator.
    const { tools } = await client.listTools()
    return await run(client, tools)
  } finally {
    await client.close()
  }
}
