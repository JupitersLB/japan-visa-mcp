import { serveStdio } from '@modelcontextprotocol/server/stdio'
import { syntheticResponse } from './synthetic-api.ts'
import { createServer } from './tool.ts'

serveStdio(() => createServer(syntheticResponse))
