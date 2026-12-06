import { mkdirSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import db from '../src/config/db.js'

const backendRoot = resolve(fileURLToPath(new URL('..', import.meta.url)))
const timestamp = new Date().toISOString().replace(/[:.]/g, '-')
const outputPath = resolve(backendRoot, 'backups', `campus-${timestamp}.db`)

try {
  mkdirSync(dirname(outputPath), { recursive: true })
  await db.backup(outputPath)
  console.log(`SQLite backup written to ${outputPath}`)
} finally {
  db.close()
}
