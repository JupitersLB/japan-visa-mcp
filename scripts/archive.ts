import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import {
  chmodSync, copyFileSync, lstatSync, mkdtempSync, readdirSync, renameSync, rmSync, writeFileSync,
} from 'node:fs'
import { join, relative, resolve } from 'node:path'
import { isDeepStrictEqual } from 'node:util'
import { checkRegistry, releaseManifest } from './metadata.ts'

const entry = 'dist/server.js'

// Inspect the archive pnpm produced, including any files a package manager includes automatically.
export const checkArchive = (archive: string) => {
  const manifest = releaseManifest()
  const expected = [...manifest.files, 'LICENSE', 'README.md', 'package.json'].map(path => 'package/' + path)
  const paths = execFileSync('tar', ['-tzf', archive], { encoding: 'utf8' }).trimEnd().split('\n')
  assert.deepEqual(paths.sort(), expected.sort(), 'Unexpected npm package contents')
  const listing = execFileSync('tar', ['-tvzf', archive], { encoding: 'utf8' }).trimEnd().split('\n')
  assert.ok(listing.every(line => line.startsWith('-')), 'Only regular files are permitted')
  assert.ok(listing.some(line => line.startsWith('-rwx') && line.endsWith('package/' + entry)), 'CLI is not executable')
  const read = (path: string) => execFileSync('tar', ['-xOzf', archive, 'package/' + path], { encoding: 'utf8' })
  assert.ok(isDeepStrictEqual(JSON.parse(read('package.json')), manifest), 'Unexpected npm manifest or scripts')
  assert.ok(read(entry).startsWith('#!/usr/bin/env node\n'), 'Missing executable header')
}

// Compile into an empty directory so a previous build or an untracked checkout file cannot enter the package.
export const pack = (destination: string) => {
  checkRegistry()
  const manifest = releaseManifest()
  assert.ok(lstatSync(destination).isDirectory(), 'Expected a package output directory')
  const stage = mkdtempSync(join(resolve(destination), '.build-'))
  try {
    execFileSync('pnpm', ['run', 'build', '--outDir', join(stage, 'dist')], { stdio: 'inherit' })
    const compiled = readdirSync(stage, { recursive: true, withFileTypes: true })
      .filter(file => file.isFile())
      .map(file => relative(stage, join(file.parentPath, file.name)))
    assert.deepEqual(compiled.sort(), [...manifest.files].sort(), 'Review the compiled files against the allowlist')
    chmodSync(join(stage, entry), 0o755)
    for (const [source, target] of [['docs/distribution.md', 'README.md'], ['LICENSE', 'LICENSE']]) {
      assert.ok(lstatSync(source).isFile(), 'Expected a regular file at ' + source)
      copyFileSync(source, join(stage, target))
    }
    writeFileSync(join(stage, 'package.json'), JSON.stringify(manifest, null, 2) + '\n')
    const file = manifest.name + '-' + manifest.version + '.tgz'
    const archive = join(stage, file)
    execFileSync('pnpm', ['--dir', stage, 'pack', '--out', archive], { stdio: 'pipe' })
    checkArchive(archive)
    const output = join(destination, file)
    renameSync(archive, output)
    return output
  } finally {
    rmSync(stage, { recursive: true, force: true })
  }
}
