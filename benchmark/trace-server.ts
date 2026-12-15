// One untimed pass counts synthetic requests without adding fields to the tool.
import { serveStdio } from '@modelcontextprotocol/server/stdio'
import { createProvider } from '../src/endpoint.ts'
import { syntheticResponse } from '../src/synthetic-api.ts'
import { createServer } from '../src/tool.ts'

function countRead(request: Request) {
  process.stderr.write('read\n')
  return syntheticResponse(request)
}

serveStdio(() => createServer(createProvider({ send: countRead })))
