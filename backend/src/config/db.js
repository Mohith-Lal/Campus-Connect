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
let facultyColumns = db.pragma('table_info(faculty)')
if (facultyColumns.some((column) => column.name === 'user_id' && column.notnull === 1)) {
  db.pragma('foreign_keys = OFF')
  try {
    db.exec(`
      BEGIN IMMEDIATE;
      CREATE TABLE faculty_migrated (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER UNIQUE NULL REFERENCES users(id),
        name TEXT NOT NULL,
        designation TEXT NULL,
        department TEXT NOT NULL DEFAULT 'Computer Science',
        subjects TEXT NOT NULL DEFAULT '[]',
        staff_room TEXT NULL,
        phone TEXT NULL,
        photo_url TEXT NULL,
        is_active INTEGER NOT NULL DEFAULT 1,
        official_email TEXT NULL,
        profile_url TEXT NULL,
        source_key TEXT NULL UNIQUE,
        verification_status TEXT NOT NULL DEFAULT 'needs_verification'
          CHECK (verification_status IN ('verified','needs_verification','missing_photo')),
        created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
        updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
      );
      INSERT INTO faculty_migrated (
        id,user_id,name,designation,department,subjects,staff_room,phone,photo_url,is_active
      ) SELECT id,user_id,name,designation,department,subjects,staff_room,phone,photo_url,is_active
        FROM faculty;
      DROP TABLE faculty;
      ALTER TABLE faculty_migrated RENAME TO faculty;
      COMMIT;
    `)
  } catch (error) {
    try { db.exec('ROLLBACK') } catch { /* no open migration transaction */ }
    throw error
  } finally {
    db.pragma('foreign_keys = ON')
  }
} else {
  facultyColumns = db.pragma('table_info(faculty)')
  const facultyMigrations = [
    ['official_email', 'TEXT NULL'],
    ['profile_url', 'TEXT NULL'],
    ['source_key', 'TEXT NULL'],
    ['verification_status', "TEXT NOT NULL DEFAULT 'needs_verification'"],
    ['created_at', "TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP"],
    ['updated_at', "TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP"],
  ]
  for (const [name, declaration] of facultyMigrations) {
    if (!facultyColumns.some((column) => column.name === name)) {
      db.exec(`ALTER TABLE faculty ADD COLUMN ${name} ${declaration}`)
    }
  }
}
db.exec(`
  CREATE INDEX IF NOT EXISTS idx_faculty_name ON faculty(name COLLATE NOCASE);
  CREATE UNIQUE INDEX IF NOT EXISTS idx_faculty_official_email
    ON faculty(official_email COLLATE NOCASE)
    WHERE official_email IS NOT NULL AND trim(official_email) <> '';
  UPDATE faculty
  SET source_key = NULL
  WHERE source_key IS NOT NULL
    AND id NOT IN (
      SELECT MIN(id) FROM faculty
      WHERE source_key IS NOT NULL
      GROUP BY source_key
    );
  CREATE UNIQUE INDEX IF NOT EXISTS idx_faculty_source_key
    ON faculty(source_key)
    WHERE source_key IS NOT NULL AND trim(source_key) <> '';
`)
const eventColumns = db.pragma('table_info(events)')
if (!eventColumns.some(({ name }) => name === 'is_public')) {
  db.exec('ALTER TABLE events ADD COLUMN is_public INTEGER NOT NULL DEFAULT 0')
}
const timetableColumns = db.pragma('table_info(timetable_entries)')
const timetableMigrations = [
  ['subject_code', 'TEXT NULL'],
  ['session_type', "TEXT NOT NULL DEFAULT 'Other'"],
  ['batch', 'TEXT NULL'],
  ['original_ref', 'TEXT NULL'],
  ['verification_status', "TEXT NOT NULL DEFAULT 'verified'"],
  ['verified_at', 'TEXT NULL'],
  ['verified_by', 'INTEGER NULL REFERENCES users(id)'],
]
for (const [name, declaration] of timetableMigrations) {
  if (!timetableColumns.some((column) => column.name === name)) {
    db.exec(`ALTER TABLE timetable_entries ADD COLUMN ${name} ${declaration}`)
  }
}

export default db
