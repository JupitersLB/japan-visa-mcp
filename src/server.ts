#!/usr/bin/env node
import { serveStdio, StdioServerTransport } from '@modelcontextprotocol/server/stdio'
import { createServer } from './mcp/tool.ts'
import { createProvider } from './predictions/provider.ts'

const args = process.argv.slice(2)
if (args.length > 1 || (args.length === 1 && args[0] !== '--live')) {
  console.error('Usage: japan-visa-mcp [--live]')
  process.exit(1)
}

// Load just the selected transport. A live server never loads the invented reports.
const provider = args[0] === '--live'
  ? createProvider({ live: true, send: (await import('./predictions/live.ts')).fetchLive })
  : createProvider({ send: (await import('./demo/transport.ts')).syntheticResponse })

// The SDK pauses a closed transport's input. This process owns its pipe and
// must also release it if the read buffer overflows before the client sends EOF.
class ProcessTransport extends StdioServerTransport {
  override async close() {
    await super.close()
    process.stdin.destroy()
  }
}

const transport = new ProcessTransport(process.stdin, process.stdout, { maxBufferSize: 128 * 1024 })
serveStdio(() => createServer(provider), { transport })
