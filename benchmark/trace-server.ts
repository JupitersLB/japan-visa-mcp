// One untimed pass counts synthetic requests without adding fields to the tool.
import { serveStdio } from '@modelcontextprotocol/server/stdio'
import { syntheticResponse } from '../src/demo/transport.ts'
import { createServer } from '../src/mcp/tool.ts'
import { createProvider } from '../src/predictions/provider.ts'

const countRead = (request: Request) => {
  process.stderr.write('read\n')
  return syntheticResponse(request)
}

serveStdio(() => createServer(createProvider({ send: countRead })))
