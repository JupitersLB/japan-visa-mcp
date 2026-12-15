// One untimed pass counts synthetic requests without adding fields to the tool.
import { serveStdio } from '@modelcontextprotocol/server/stdio'
import { createServer } from '../src/tool.ts'
import { syntheticResponse } from '../src/synthetic-api.ts'

serveStdio(() => createServer(request => {
  process.stderr.write('read\n')
  return syntheticResponse(request)
}))
