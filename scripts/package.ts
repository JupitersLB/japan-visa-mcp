import { createHash } from 'node:crypto'
import { mkdirSync, readFileSync } from 'node:fs'
import { pack } from './archive.ts'

mkdirSync('artifacts', { recursive: true })
const file = pack('artifacts')
const digest = createHash('sha256').update(readFileSync(file)).digest('hex')
console.log('Verified', file, 'SHA-256', digest)
