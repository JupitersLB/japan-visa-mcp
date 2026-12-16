import assert from 'node:assert/strict'
import { setTimeout as sleep } from 'node:timers/promises'
import { checkRegistry } from '../metadata.ts'
import { git, releaseCommit } from '../release-tag.ts'
import { predicate, verifyProvenance, type VerifySignature } from './provenance.ts'

const npm = 'https://registry.npmjs.org'
const registry = 'https://registry.modelcontextprotocol.io/v0.1/servers/'
const name = 'japan-visa-mcp'
const official = 'io.modelcontextprotocol.registry/official'

type Options = {
  cwd?: string
  release?: { tag: string, sha: string }
  request?: typeof fetch
  verifySignature?: VerifySignature
  wait?: () => Promise<void>
}

const older = (current: string, target: string) => {
  assert.match(current, /^\d+\.\d+\.\d+$/)
  const parts = target.split('.').map(BigInt)
  for (const [index, part] of current.split('.').map(BigInt).entries()) {
    if (part !== parts[index]) return part < parts[index]
  }
  return false
}

const publicApi = (request: typeof fetch) => {
  const get = (url: string) => request(url, { redirect: 'error', signal: AbortSignal.timeout(20_000) })
  const required = async (url: string) => {
    const response = await get(url)
    assert.equal(response.status, 200, 'Unexpected HTTP status for ' + url)
    return response
  }
  return {
    read: async (url: string) => (await required(url)).json(),
    download: async (url: string) => (await required(url)).arrayBuffer(),
    lookup: async (url: string) => {
      const response = await get(url)
      if (response.status === 404) return
      assert.equal(response.status, 200, 'Unexpected HTTP status for ' + url)
      return response.json()
    },
  }
}

type API = ReturnType<typeof publicApi>

// Staging can finish minutes or days before a maintainer approves the package on npm.
const publicRelease = async ({ read }: API, { release, wait = () => sleep(30_000) }: Options) => {
  if (release) assert.match(release.tag, /^v\d+\.\d+\.\d+$/)
  for (let attempt = 0; attempt <= 10; attempt++) {
    if (attempt) await wait()
    const info = await read(npm + '/' + name)
    assert.equal(info.name, name)
    const version: string = info['dist-tags'].latest
    assert.match(version, /^\d+\.\d+\.\d+$/)
    if (!release || 'v' + version === release.tag) return { version, published: info.versions[version] }
  }
}

const checkListing = async ({ read, lookup }: API, server: { name: string, version: string }) => {
  const versions = registry + encodeURIComponent(server.name) + '/versions/'
  const exact = await lookup(versions + server.version)
  const latest = await read(versions + 'latest')
  assert.equal(latest._meta[official].status, 'active')
  assert.equal(latest._meta[official].isLatest, true)
  if (exact === undefined) {
    assert.equal(latest.server.name, server.name)
    assert.ok(older(latest.server.version, server.version), 'Refusing a rollback or inconsistent Registry state')
    return 'missing'
  }
  assert.deepEqual(exact.server, server, 'Conflicting version in the MCP Registry')
  assert.equal(exact._meta[official].status, 'active')
  assert.equal(exact._meta[official].isLatest, true)
  assert.deepEqual(latest.server, server, 'Latest MCP Registry entry does not match')
  return 'current'
}

// Read-only even when a listing is missing. Only pass the tagged manifest to the publisher.
export const reconcile = async (options: Options = {}) => {
  const { cwd = process.cwd(), release, request = fetch, verifySignature } = options
  const api = publicApi(request)
  const target = await publicRelease(api, options)
  if (!target) {
    assert.ok(release)
    return { status: 'deferred', version: release.tag.slice(1) } as const
  }
  const { version, published } = target
  const commit = releaseCommit(cwd, version)
  if (release) assert.equal(release.sha, commit, 'Release run must match the tag')
  const source = JSON.parse(git(cwd, 'show', commit + ':package.json'))
  const manifest = git(cwd, 'show', commit + ':server.json')
  const server = JSON.parse(manifest)
  assert.equal(source.version, version)
  checkRegistry(server, source)

  for (const key of ['name', 'version', 'mcpName', 'description', 'repository']) {
    assert.deepEqual(published[key], source[key], 'Unexpected npm ' + key)
  }
  const { dist } = published
  const archiveUrl = npm + '/' + name + '/-/' + name + '-' + version + '.tgz'
  const proofUrl = npm + '/-/npm/v1/attestations/' + name + '@' + version
  assert.equal(dist.tarball, archiveUrl)
  assert.equal(dist.attestations.url, proofUrl)
  assert.equal(dist.attestations.provenance.predicateType, predicate)
  const { attestations } = await api.read(proofUrl)
  const proofs = attestations.filter((entry: { predicateType: string }) => entry.predicateType === predicate)
  assert.equal(proofs.length, 1, 'Expected one npm provenance statement')
  const archive = await api.download(archiveUrl)
  await verifyProvenance(proofs[0].bundle, archive, dist.integrity, { name, version, commit }, verifySignature)

  const status = await checkListing(api, server)
  if (status === 'missing') return { status, version, commit, manifest } as const
  return { status, version, commit } as const
}
