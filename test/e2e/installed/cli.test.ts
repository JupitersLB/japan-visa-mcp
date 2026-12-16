import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { copyFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio'
import { cases } from '../../../examples/cases.ts'
import project from '../../../package.json' with { type: 'json' }
import { ask, withClient } from '../../../src/mcp/client.ts'

test('a clean consumer can run the installed CLI in both modes', async t => {
  const root = mkdtempSync(join(tmpdir(), 'japan-visa-consumer-'))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  const cwd = join(root, 'unrelated')
  const app = join(root, 'consumer')
  mkdirSync(app)
  mkdirSync(cwd)
  const archive = project.name + '-' + project.version + '.tgz'
  copyFileSync(join('artifacts', archive), join(app, archive))
  writeFileSync(join(app, 'package.json'), JSON.stringify({
    private: true, packageManager: project.packageManager, dependencies: { [project.name]: 'file:./' + archive },
  }))
  execFileSync('pnpm', ['install', '--ignore-scripts', '--no-frozen-lockfile', '--prefer-offline'], {
    cwd: app, stdio: 'inherit', timeout: 90_000,
  })

  const command = join(app, 'node_modules', '.bin', project.name)
  const demo = new StdioClientTransport({ command, cwd })
  await withClient(async (installed, tools) => {
    await withClient(async (source, expectedTools) => {
      assert.deepEqual(tools, expectedTools)
      for (const { name, input } of cases) {
        assert.deepEqual(await ask(installed, input), await ask(source, input), name)
      }
    })
  }, demo)

  const stub = new URL('../../support/live-service.ts', import.meta.url)
  const live = new StdioClientTransport({
    command, cwd, args: ['--live'], env: { NODE_OPTIONS: '--import=' + stub.href },
  })
  await withClient(async (client, tools) => {
    assert.equal(tools[0].annotations?.openWorldHint, true)
    const group = { bureau: 'Tokyo', category: 'permanent-residence', report: '2025-09', basis: 'published' }
    const ambiguous = await ask(client, { ...group, submitted: 'February' })
    assert.equal(ambiguous.structuredContent.outcome.status, 'clarification')
    const { outcome, source } = (await ask(client, { ...group, submitted: '2025-02' })).structuredContent
    assert.match(source, /Japan Visa Predictions \(live\)/)
    assert.equal(outcome.status, 'unavailable')
    assert.equal(outcome.reason, 'missing_published_history')
    assert.ok(!('changeMonths' in outcome))
  }, live)
})
