// One untimed pass counts actual provider reads without adding fields to the tool.
import { serveStdio } from '@modelcontextprotocol/server/stdio'
import { createServer } from '../src/tool.ts'
import { readReport } from '../src/fixtures.ts'

serveStdio(() => createServer((group, report) => {
  process.stderr.write('read\n')
  return readReport(group, report)
}))
