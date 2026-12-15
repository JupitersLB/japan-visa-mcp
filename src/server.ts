import { serveStdio } from '@modelcontextprotocol/server/stdio'
import { fetchLive } from './live.ts'
import { syntheticResponse } from './synthetic-api.ts'
import { createServer } from './tool.ts'

const args = process.argv.slice(2)
if (args.length > 1 || (args.length === 1 && args[0] !== '--live')) {
  console.error('Usage: node src/server.ts [--live]')
  process.exit(1)
}
const live = args[0] === '--live'
serveStdio(() => createServer(live ? fetchLive : syntheticResponse, { live }))
