import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import project from '../../package.json' with { type: 'json' }

const guard = fileURLToPath(new URL('../../scripts/verify-release.ts', import.meta.url))

test('only a version-matched tag on the integrated history can progress to delivery', t => {
  // Synthetic Git objects and refs live only in a disposable database with no remote.
  const cwd = mkdtempSync(join(tmpdir(), 'japan-visa-release-'))
  t.after(() => rmSync(cwd, { recursive: true, force: true }))
  const env = {
    PATH: process.env.PATH, GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_GLOBAL: '/dev/null',
    GIT_AUTHOR_NAME: 'Fixture', GIT_AUTHOR_EMAIL: 'fixture@example.invalid',
    GIT_COMMITTER_NAME: 'Fixture', GIT_COMMITTER_EMAIL: 'fixture@example.invalid',
  }
  const git = (...args: string[]) =>
    execFileSync('git', args, { cwd, env, input: '', encoding: 'utf8' }).trim()

  git('init', '--bare', '--quiet', '--initial-branch=master')
  const tree = git('mktree')
  const commit = (label: string, ...parents: string[]) =>
    git('commit-tree', tree, '-m', label, ...parents.flatMap(parent => ['-p', parent]))
  const base = commit('base')
  const side = commit('side', base)
  const merge = commit('integration', base, side)
  const sibling = commit('unmerged', base)
  git('update-ref', 'refs/remotes/origin/master', merge)

  const tag = 'refs/tags/v' + project.version
  const run = (head: string, ref = tag, sha = head, target = head) => {
    git('update-ref', 'HEAD', head)
    git('update-ref', tag, target)
    const result = spawnSync(process.execPath, [guard], {
      cwd, env: { ...env, GITHUB_REF: ref, GITHUB_SHA: sha }, encoding: 'utf8',
    })
    assert.ifError(result.error)
    return result
  }

  for (const head of [merge, base]) {
    const result = run(head)
    assert.equal(result.status, 0, result.stderr)
    assert.ok(result.stdout.includes(head))
  }
  for (const result of [
    run(side), run(sibling), run(merge, 'refs/heads/v' + project.version),
    run(merge, 'refs/tags/v99.99.99'), run(merge, tag + '-preview'),
    run(merge, tag, side), run(merge, tag, merge, side),
  ]) {
    assert.notEqual(result.status, 0)
    assert.match(result.stderr, /first-parent history|Tag must|Checkout must/)
  }
})
