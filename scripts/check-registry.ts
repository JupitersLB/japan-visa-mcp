import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { AjvJsonSchemaValidator } from '@modelcontextprotocol/client/validators/ajv'
import server from '../server.json' with { type: 'json' }
import { checkRegistry, schemaUrl } from './metadata.ts'

checkRegistry()
// Only compile a reviewed schema. A changed upstream document requires an explicit update.
const expected = '3fba09590c99f61735d234822279f4223fab9e300c0a81e81c91ab62a4114de0'
const response = await fetch(schemaUrl, { redirect: 'error', signal: AbortSignal.timeout(15_000) })
assert.equal(response.status, 200, 'Failed to fetch the MCP Registry schema')
const schema = await response.text()
assert.equal(createHash('sha256').update(schema).digest('hex'), expected, 'Unexpected MCP Registry schema digest')
const validate = new AjvJsonSchemaValidator().getValidator(JSON.parse(schema))
const result = validate(server)
assert.ok(result.valid, result.errorMessage)
console.log('Validated server.json against', schemaUrl)
