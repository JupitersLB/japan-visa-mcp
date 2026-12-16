import assert from 'node:assert/strict'
import project from '../package.json' with { type: 'json' }
import server from '../server.json' with { type: 'json' }

export const schemaUrl = 'https://static.modelcontextprotocol.io/schemas/2025-12-11/server.schema.json'
export const repositoryUrl = 'https://github.com/JupitersLB/japan-visa-mcp'
const exactVersion = /^\d+\.\d+\.\d+$/

// Select public fields explicitly. Never propagate workspace scripts or local development settings.
export const releaseManifest = (source = project) => {
  const { name, version, description, mcpName, license, type, repository, homepage, bugs } = source
  const { engines, bin, files, dependencies } = source
  assert.equal(source.private, true, 'Keep the checkout private to npm')
  assert.equal(name, 'japan-visa-mcp')
  assert.equal(mcpName, 'io.github.JupitersLB/' + name)
  assert.match(version, exactVersion)
  assert.ok(description.length > 0 && description.length <= 100)
  assert.deepEqual(repository, { type: 'git', url: 'git+' + repositoryUrl + '.git' })
  assert.deepEqual(bin, { [name]: 'dist/server.js' })
  assert.deepEqual(Object.keys(dependencies).sort(), ['@modelcontextprotocol/server', 'zod'])
  for (const pin of Object.values(dependencies)) assert.match(pin, exactVersion)
  for (const path of files) assert.match(path, /^dist\/(?:[a-z]+\/)?[a-z-]+\.js$/)

  return {
    name, version, description, mcpName, license, type, repository, homepage, bugs, engines, bin, files, dependencies,
  }
}

// Only advertise the offline stdio launch. An installer must never opt a user into sending group details.
export const checkRegistry = (metadata: unknown = server, source = project) => {
  const { name, version, description, mcpName } = releaseManifest(source)
  assert.deepEqual(metadata, {
    $schema: schemaUrl,
    name: mcpName,
    title: 'Japan Visa MCP',
    description,
    repository: { url: repositoryUrl, source: 'github' },
    version,
    packages: [{ registryType: 'npm', identifier: name, version, transport: { type: 'stdio' } }],
  }, 'server.json must match the npm package and default stdio launch')
}
