import assert from 'node:assert/strict'
import project from '../package.json' with { type: 'json' }
import { checkRegistry } from './metadata.ts'
import { git, releaseCommit } from './release-tag.ts'

checkRegistry()
const cwd = process.cwd()
const tag = 'refs/tags/v' + project.version
assert.equal(process.env.GITHUB_REF, tag, 'Tag must match the npm and Registry versions')
const sha = process.env.GITHUB_SHA
assert.ok(sha && /^[0-9a-f]{40}$/.test(sha), 'Expected a full GitHub event SHA')
const commit = git(cwd, 'rev-parse', '--verify', 'HEAD').trim()
assert.equal(git(cwd, 'rev-parse', '--verify', sha + '^{commit}').trim(), commit, 'Checkout must match the push')
assert.equal(releaseCommit(cwd, project.version), commit, 'Tag must still point to the checkout')
console.log('Verified', tag, 'at', commit)
