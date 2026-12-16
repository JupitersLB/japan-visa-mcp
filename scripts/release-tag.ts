import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'

export const git = (cwd: string, ...args: string[]) =>
  execFileSync('git', args, { cwd, encoding: 'utf8' })

export const releaseCommit = (cwd: string, version: string) => {
  assert.match(version, /^(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)$/)
  const ref = 'refs/tags/v' + version
  const commit = git(cwd, 'rev-parse', '--verify', ref + '^{commit}').trim()
  // A side commit brought in by a merge was never the integrated result.
  const history = git(cwd, 'rev-list', '--first-parent', 'refs/remotes/origin/master')
  assert.ok(history.split('\n').includes(commit), 'Release commit must be on the first-parent history of master')
  return commit
}
