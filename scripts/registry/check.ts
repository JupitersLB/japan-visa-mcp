import assert from 'node:assert/strict'
import { appendFileSync } from 'node:fs'
import { reconcile } from './reconcile.ts'

const env = process.env
const release = env.GITHUB_EVENT_NAME === 'workflow_run'
  ? { tag: env.RELEASE_TAG ?? '', sha: env.RELEASE_SHA ?? '' }
  : undefined
const result = await reconcile({ release })
if (result.status === 'deferred') {
  console.log('Waiting for npm latest to reach', result.version, '– scheduled checks will retry.')
} else {
  console.log('Verified npm integrity and signed release provenance for', result.version, 'at', result.commit)
  if (result.status === 'current') {
    console.log('The exact and latest Registry entries are active and match. No publication needed.')
  } else {
    console.log('Missing Registry version', result.version)
    assert.notEqual(env.VERIFY_ONLY, 'true', 'Verification requested without publication')
    if (env.GITHUB_OUTPUT) {
      const manifest = Buffer.from(result.manifest).toString('base64')
      appendFileSync(env.GITHUB_OUTPUT, 'manifest=' + manifest + '\npublish=true\n')
    }
  }
}
