import { serveStdio, StdioServerTransport } from '@modelcontextprotocol/server/stdio'
import { createProvider } from './endpoint.ts'
import { fetchLive } from './live.ts'
import { syntheticResponse } from './synthetic-api.ts'
import { createServer } from './tool.ts'

const args = process.argv.slice(2)
if (args.length > 1 || (args.length === 1 && args[0] !== '--live')) {
  console.error('Usage: node src/server.ts [--live]')
  process.exit(1)
}
const provider = args[0] === '--live'
  ? createProvider({ live: true, send: fetchLive })
  : createProvider({ send: syntheticResponse })
// The SDK pauses a closed transport's input. This process owns its pipe and
// must also release it if the read buffer overflows before the client sends EOF.
class ProcessTransport extends StdioServerTransport {
  async close() {
    await super.close()
    process.stdin.destroy()
  }
}

const transport = new ProcessTransport(process.stdin, process.stdout, { maxBufferSize: 128 * 1024 })
serveStdio(() => createServer(provider), { transport })
