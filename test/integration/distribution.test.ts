import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { chmodSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { checkArchive, pack } from '../../scripts/archive.ts'
import { checkRegistry } from '../../scripts/metadata.ts'
import registry from '../../server.json' with { type: 'json' }

test('the packed CLI matches its Registry entry and rejects unsafe archives', t => {
  const cwd = mkdtempSync(join(tmpdir(), 'japan-visa-verify-'))
  t.after(() => rmSync(cwd, { recursive: true, force: true }))
  const original = pack(cwd)
  execFileSync('tar', ['-xzf', original], { cwd })
  const path = join(cwd, 'package/package.json')
  const pkg = JSON.parse(readFileSync(path, 'utf8'))
  const [entry] = registry.packages
  assert.equal(pkg.mcpName, registry.name)
  assert.equal(pkg.name, entry.identifier)
  assert.equal(pkg.version, entry.version)
  assert.equal(pkg.version, registry.version)
  assert.deepEqual(pkg.bin, { 'japan-visa-mcp': 'dist/server.js' })
  assert.equal(pkg.private, undefined)
  assert.equal(pkg.scripts, undefined)
  assert.equal(pkg.devDependencies, undefined)
  assert.deepEqual(Object.keys(pkg.dependencies).sort(), ['@modelcontextprotocol/server', 'zod'])

  const guide = readFileSync(join(cwd, 'package/README.md'), 'utf8')
  assert.ok(guide.includes(pkg.name + '-' + pkg.version + '.tgz'))

  const paths = execFileSync('tar', ['-tzf', original], { encoding: 'utf8' }).trimEnd().split('\n')
  const changed = join(cwd, 'changed.tgz')
  const repack = (...extra: string[]) => execFileSync('tar', ['-czf', changed, ...paths, ...extra], { cwd })
  repack()
  checkArchive(changed)
  writeFileSync(join(cwd, 'package/dist/unexpected.js'), '// inert')
  repack('package/dist/unexpected.js')
  assert.throws(() => checkArchive(changed), /Unexpected npm package contents/)

  const cli = join(cwd, 'package/dist/server.js')
  chmodSync(cli, 0o644)
  repack()
  assert.throws(() => checkArchive(changed), /CLI is not executable/)
  chmodSync(cli, 0o755)

  writeFileSync(path, JSON.stringify({ ...pkg, scripts: { postinstall: 'echo unexpected' } }))
  repack()
  assert.throws(() => checkArchive(changed), /Unexpected npm manifest/)
})

test('the Registry entry cannot drift from the default package launch', () => {
  checkRegistry()
  const [entry] = registry.packages
  for (const change of [
    { name: 'io.github.other/japan-visa-mcp' },
    { packages: [{ ...entry, version: '99.99.99' }] },
    { packages: [{ ...entry, identifier: 'another-package' }] },
    { packages: [{ ...entry, transport: { type: 'streamable-http' } }] },
    { packages: [{ ...entry, packageArguments: [{ type: 'positional', value: '--live' }] }] },
  ]) {
    assert.throws(() => checkRegistry({ ...registry, ...change }), /server.json must match/)
  }
})
