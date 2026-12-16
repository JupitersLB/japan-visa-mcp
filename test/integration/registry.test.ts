import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test, type TestContext } from 'node:test'
import project from '../../package.json' with { type: 'json' }
import server from '../../server.json' with { type: 'json' }
import { reconcile } from '../../scripts/registry/reconcile.ts'
import type { VerifySignature } from '../../scripts/registry/provenance.ts'

const npm = 'https://registry.npmjs.org'
const name = 'japan-visa-mcp'
const version = '1.2.10'
const tag = 'v' + version
const ref = 'refs/tags/' + tag
const repository = 'https://github.com/JupitersLB/japan-visa-mcp'
const path = '.github/workflows/release.yml'
const predicateType = 'https://slsa.dev/provenance/v1'
const official = 'io.modelcontextprotocol.registry/official'
const versions = 'https://registry.modelcontextprotocol.io/v0.1/servers/io.github.JupitersLB%2Fjapan-visa-mcp/versions/'

// The disposable tag deliberately differs from the working tree. No keys or network are needed.
const fixture = (t: TestContext, unsafe = false) => {
  const cwd = mkdtempSync(join(tmpdir(), 'registry-'))
  t.after(() => rmSync(cwd, { recursive: true, force: true }))
  const git = (...args: string[]) => execFileSync('git', args, {
    cwd, encoding: 'utf8', env: { PATH: process.env.PATH, GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_GLOBAL: '/dev/null' },
  }).trim()
  const source = { ...project, version }
  const launch = { ...server.packages[0], version, ...(unsafe && { packageArguments: ['--live'] }) }
  const manifest = { ...server, version, packages: [launch] }
  const text = JSON.stringify(manifest, null, 2) + '\n'
  writeFileSync(join(cwd, 'server.json'), text)
  writeFileSync(join(cwd, 'package.json'), JSON.stringify(source))
  git('init', '-q', '--initial-branch=master')
  git('add', 'server.json', 'package.json')
  git('-c', 'user.name=Fixture', '-c', 'user.email=fixture@example.invalid', 'commit', '-qm', 'fixture')
  const sha = git('rev-parse', 'HEAD')
  git('update-ref', ref, sha)
  git('update-ref', 'refs/remotes/origin/master', sha)

  const bytes = 'synthetic npm archive'
  const digest = createHash('sha512').update(bytes).digest()
  const dist = {
    integrity: 'sha512-' + digest.toString('base64'),
    tarball: npm + '/' + name + '/-/' + name + '-' + version + '.tgz',
    attestations: { url: npm + '/-/npm/v1/attestations/' + name + '@' + version, provenance: { predicateType } },
  }
  const published = { ...source, dist }
  const info = { name, 'dist-tags': { latest: version }, versions: { [version]: published } }
  const build = {
    internalParameters: { github: { event_name: 'push' } },
    externalParameters: { workflow: { ref, repository, path } },
    resolvedDependencies: [{ uri: 'git+' + repository + '@' + ref, digest: { gitCommit: sha } }],
  }
  const statement = {
    _type: 'https://in-toto.io/Statement/v1', predicateType, predicate: { buildDefinition: build },
    subject: [{ name: 'pkg:npm/' + name + '@' + version, digest: { sha512: digest.toString('hex') } }],
  }
  const record = { server: manifest, _meta: { [official]: { status: 'active', isLatest: true } } }
  const state = {
    exact: structuredClone(record), latest: structuredClone(record), status: 200,
    archive: bytes, signature: true, proof: true, waits: 0, checks: 0,
  }
  const request: typeof fetch = async (url, init) => {
    assert.equal(init?.redirect, 'error')
    assert.equal(init?.method ?? 'GET', 'GET')
    switch (url) {
      case npm + '/' + name: return Response.json(info)
      case dist.tarball: return new Response(state.archive)
      case dist.attestations.url: {
        const payload = Buffer.from(JSON.stringify(statement)).toString('base64')
        const bundle = { dsseEnvelope: { payload, payloadType: 'application/vnd.in-toto+json' } }
        return Response.json({ attestations: state.proof ? [{ predicateType, bundle }] : [] })
      }
      case versions + version: return Response.json(state.exact, { status: state.status })
      case versions + 'latest': return Response.json(state.latest)
      default: throw new Error('Unexpected request to ' + url)
    }
  }
  const verifySignature: VerifySignature = async (_, policy) => {
    const identity = repository + '/' + path + '@' + ref
    const matches = new RegExp(policy.certificateIdentityURI!)
    assert.match(identity, matches)
    assert.doesNotMatch(identity + '0', matches)
    assert.doesNotMatch(identity.replace('github.com', 'github-com'), matches)
    assert.equal(policy.certificateIssuer, 'https://token.actions.githubusercontent.com')
    assert.equal(policy.certificateOIDs?.['1.3.6.1.4.1.57264.1.13'], sha)
    assert.equal(policy.certificateOIDs?.['1.3.6.1.4.1.57264.1.23'], '\x0c\x0enpm-production')
    state.checks++
    assert.ok(state.signature, 'Invalid signature')
  }
  const wait = async () => { state.waits++ }
  const options = { cwd, request, wait, verifySignature }
  return { info, published, statement, build, state, options, text, release: { tag, sha } }
}

test('staging alone defers, later catch-up selects the tagged bytes, repeat runs do nothing', async t => {
  const { options, state, release, info, text } = fixture(t)
  info['dist-tags'].latest = '1.2.9'
  assert.deepEqual(await reconcile({ ...options, release }), { status: 'deferred', version })
  assert.equal(state.waits, 10)
  assert.equal(state.checks, 0)

  info['dist-tags'].latest = version
  state.status = 404
  state.latest.server.version = '1.2.9'
  assert.deepEqual(await reconcile(options), { status: 'missing', version, commit: release.sha, manifest: text })
  state.status = 200
  state.latest.server.version = version
  const current = { status: 'current', version, commit: release.sha }
  assert.deepEqual(await reconcile(options), current)
  assert.deepEqual(await reconcile({ ...options, release }), current)
  assert.equal(state.checks, 3)
})

test('a release approved during the wait must match the triggering tag and commit', async t => {
  const { options, release, info } = fixture(t)
  info['dist-tags'].latest = '1.2.9'
  const wait = async () => { info['dist-tags'].latest = version }
  assert.equal((await reconcile({ ...options, release, wait })).status, 'current')
  await assert.rejects(reconcile({ ...options, release: { ...release, sha: '0'.repeat(40) } }), /match the tag/)
  await assert.rejects(reconcile(fixture(t, true).options), /default stdio launch/)
})

test('reject incompatible npm identity, archive, signature and signed source', async t => {
  const { options, state, published, statement, build } = fixture(t)
  const rejectChange = async <T, K extends keyof T>(object: T, key: K, value: T[K]) => {
    const before = object[key]
    object[key] = value
    await assert.rejects(reconcile(options))
    object[key] = before
  }
  await rejectChange(published, 'name', 'different')
  await rejectChange(published, 'version', '1.2.9')
  await rejectChange(published, 'mcpName', 'other/server')
  await rejectChange(published.dist, 'tarball', 'https://example.invalid/file')
  await rejectChange(state, 'archive', 'tampered')
  await rejectChange(state, 'proof', false)
  await rejectChange(state, 'signature', false)
  await rejectChange(statement.subject[0], 'name', 'pkg:npm/other@1.2.10')
  await rejectChange(statement.subject[0].digest, 'sha512', '0'.repeat(128))
  await rejectChange(build.resolvedDependencies[0].digest, 'gitCommit', '0'.repeat(40))
  const workflow = build.externalParameters.workflow
  await rejectChange(workflow, 'path', '.github/workflows/other.yml')
  await rejectChange(workflow, 'repository', 'https://github.com/other/repository')
  await rejectChange(workflow, 'ref', 'refs/heads/master')
  await rejectChange(build.internalParameters.github, 'event_name', 'pull_request')
})

test('Registry conflicts, inactive records, HTTP failures and rollbacks cannot authorise a write', async t => {
  const { options, state } = fixture(t)
  state.exact.server.title = 'Different'
  await assert.rejects(reconcile(options), /Conflicting/)
  state.exact.server.title = server.title
  state.exact._meta[official].status = 'deleted'
  await assert.rejects(reconcile(options))
  state.exact._meta[official].status = 'active'
  state.latest.server.version = '1.2.9'
  await assert.rejects(reconcile(options), /Latest MCP Registry/)
  state.status = 503
  await assert.rejects(reconcile(options), /HTTP status/)
  state.status = 404
  state.latest.server.version = '1.3.0'
  await assert.rejects(reconcile(options), /rollback/)
})
