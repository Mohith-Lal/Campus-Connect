import process from 'node:process'
import Database from 'better-sqlite3'
import 'dotenv/config'
import { mkdirSync, readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const backendRoot = resolve(dirname(fileURLToPath(import.meta.url)), '../..')
export function resolveDatabasePath(databasePath = process.env.DB_PATH || './db/campus.db') {
  return resolve(backendRoot, databasePath)
}

export const resolvedDatabasePath = resolveDatabasePath()
const schemaPath = resolve(backendRoot, 'db/schema.sql')

mkdirSync(dirname(resolvedDatabasePath), { recursive: true })

const db = new Database(resolvedDatabasePath)
db.pragma('foreign_keys = ON')
db.exec(readFileSync(schemaPath, 'utf8'))
const eventColumns = db.pragma('table_info(events)')
if (!eventColumns.some(({ name }) => name === 'is_public')) {
  db.exec('ALTER TABLE events ADD COLUMN is_public INTEGER NOT NULL DEFAULT 0')
}

export default db
