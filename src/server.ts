import { serveStdio } from '@modelcontextprotocol/server/stdio'
import { readReport } from './fixtures.ts'
import { createServer } from './tool.ts'

serveStdio(() => createServer(readReport))
