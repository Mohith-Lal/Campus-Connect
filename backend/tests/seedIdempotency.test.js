import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import process from 'node:process'
import { after, test } from 'node:test'

const temporaryDirectory = mkdtempSync(join(tmpdir(), 'campus-seed-idempotency-'))
process.env.DB_PATH = join(temporaryDirectory, 'seed-test.db')
process.env.NODE_ENV = 'test'
process.env.JWT_SECRET = 'campus-connect-seed-test-secret'

const [{ default: db }, { seedAllData }] = await Promise.all([
  import('../src/config/db.js'),
  import('../db/seed.js'),
])

const countTables = [
  'campus_locations', 'users', 'faculty', 'timetable_entries', 'availability_overrides',
  'calendar_holidays', 'announcements', 'events', 'conversations', 'messages', 'event_bookmarks',
]

function snapshotCounts() {
  return Object.fromEntries(countTables.map((table) => [
    table,
    db.prepare(`SELECT count(*) AS count FROM ${table}`).get().count,
  ]))
}

after(() => {
  db.close()
  rmSync(temporaryDirectory, { recursive: true, force: true })
})

test('running the seed twice is idempotent and preserves unseeded user data', async () => {
  await seedAllData()
  const seededCounts = snapshotCounts()
  const adminId = db.prepare("SELECT id FROM users WHERE role = 'admin'").get().id
  const facultyId = db.prepare('SELECT id FROM faculty ORDER BY id LIMIT 1').get().id

  db.prepare(`
    INSERT INTO announcements (title, body, category, created_by)
    VALUES ('User-created announcement', 'Keep this row', 'general', ?)
  `).run(adminId)
  db.prepare(`
    INSERT INTO events (title, starts_at, category, created_by)
    VALUES ('User-created event', '2027-01-01T10:00:00.000Z', 'other', ?)
  `).run(adminId)
  db.prepare(`
    INSERT INTO timetable_entries (
      faculty_id, section, subject, day_of_week, start_time, end_time, room
    ) VALUES (?, 'N', 'User-created timetable row', 7, '18:00', '19:00', 'Custom room')
  `).run(facultyId)

  await seedAllData()
  const afterFirstReseed = snapshotCounts()
  await seedAllData()
  const afterSecondReseed = snapshotCounts()

  for (const table of countTables) {
    const expected = seededCounts[table] + (['announcements', 'events', 'timetable_entries'].includes(table) ? 1 : 0)
    assert.equal(afterFirstReseed[table], expected, `${table} row count changed after first reseed`)
    assert.equal(afterSecondReseed[table], expected, `${table} row count changed after second reseed`)
  }
  assert.equal(db.prepare("SELECT count(*) AS count FROM announcements WHERE title = 'User-created announcement'").get().count, 1)
  assert.equal(db.prepare("SELECT count(*) AS count FROM events WHERE title = 'User-created event'").get().count, 1)
  assert.equal(db.prepare("SELECT count(*) AS count FROM timetable_entries WHERE subject = 'User-created timetable row'").get().count, 1)
  console.log('Seed row counts after two reruns:', JSON.stringify(afterSecondReseed))
})
