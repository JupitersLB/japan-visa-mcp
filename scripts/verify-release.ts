import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import project from '../package.json' with { type: 'json' }
import { checkRegistry } from './metadata.ts'

const git = (...args: string[]) => execFileSync('git', args, { encoding: 'utf8' }).trim()

checkRegistry()
const tag = 'refs/tags/v' + project.version
assert.equal(process.env.GITHUB_REF, tag, 'Tag must match the npm and Registry versions')
const sha = process.env.GITHUB_SHA
assert.ok(sha && /^[0-9a-f]{40}$/.test(sha), 'Expected a full GitHub event SHA')
const commit = git('rev-parse', '--verify', 'HEAD')
assert.equal(git('rev-parse', '--verify', sha + '^{commit}'), commit, 'Checkout must match the push')
assert.equal(git('rev-parse', '--verify', tag + '^{commit}'), commit, 'Tag must still point to the checkout')

// A side commit brought in by a merge is reachable from master but was never its integrated result.
const history = git('rev-list', '--first-parent', 'refs/remotes/origin/master')
assert.ok(history.split('\n').includes(commit), 'Release commit must be on the first-parent history of master')
console.log('Verified', tag, 'at', commit)
