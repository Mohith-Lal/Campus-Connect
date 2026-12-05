import process from 'node:process'
import Database from 'better-sqlite3'
import 'dotenv/config'
import { mkdirSync, readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const backendRoot = resolve(dirname(fileURLToPath(import.meta.url)), '../..')
const databasePath = process.env.DB_PATH || './db/campus.db'
const resolvedDatabasePath = resolve(backendRoot, databasePath)
const schemaPath = resolve(backendRoot, 'db/schema.sql')

mkdirSync(dirname(resolvedDatabasePath), { recursive: true })

const db = new Database(resolvedDatabasePath)
db.pragma('foreign_keys = ON')
db.exec(readFileSync(schemaPath, 'utf8'))

export default db
