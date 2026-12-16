import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { verify, type Bundle, type VerifyOptions } from 'sigstore'
import { repositoryUrl } from '../metadata.ts'

export const predicate = 'https://slsa.dev/provenance/v1'
const workflow = '.github/workflows/release.yml'

export type VerifySignature = (bundle: Bundle, options: VerifyOptions) => Promise<unknown>

export const verifyProvenance = async (
  bundle: Bundle, archive: ArrayBuffer, integrity: string,
  release: { name: string, version: string, commit: string },
  verifySignature: VerifySignature = verify,
) => {
  const { name, version, commit } = release
  const ref = 'refs/tags/v' + version
  const digest = createHash('sha512').update(new Uint8Array(archive)).digest()
  assert.equal(integrity, 'sha512-' + digest.toString('base64'), 'npm integrity mismatch')
  assert.equal(bundle.dsseEnvelope?.payloadType, 'application/vnd.in-toto+json')
  const identity = repositoryUrl + '/' + workflow + '@' + ref
  await verifySignature(bundle, {
    certificateIssuer: 'https://token.actions.githubusercontent.com',
    // Sigstore interprets the identity as a regular expression.
    certificateIdentityURI: '^' + identity.replaceAll('.', '\\.') + '$',
    certificateOIDs: {
      '1.3.6.1.4.1.57264.1.13': commit,
      '1.3.6.1.4.1.57264.1.14': ref,
      '1.3.6.1.4.1.57264.1.20': 'push',
      // Fulcio's environment extension is a DER UTF8String of length 14.
      '1.3.6.1.4.1.57264.1.23': '\x0c\x0enpm-production',
    },
  })

  const statement = JSON.parse(Buffer.from(bundle.dsseEnvelope.payload, 'base64').toString())
  assert.equal(statement._type, 'https://in-toto.io/Statement/v1')
  assert.equal(statement.predicateType, predicate)
  assert.deepEqual(statement.subject, [
    { name: 'pkg:npm/' + name + '@' + version, digest: { sha512: digest.toString('hex') } },
  ], 'Provenance must cover the downloaded archive')
  const build = statement.predicate.buildDefinition
  assert.equal(build.internalParameters.github.event_name, 'push')
  assert.deepEqual(build.externalParameters.workflow, { ref, repository: repositoryUrl, path: workflow })
  assert.deepEqual(build.resolvedDependencies, [
    { uri: 'git+' + repositoryUrl + '@' + ref, digest: { gitCommit: commit } },
  ], 'Provenance must identify the tagged source commit')
}
