import assert from 'node:assert/strict'
import { once } from 'node:events'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import process from 'node:process'
import { after, before, test } from 'node:test'

const temporaryDirectory = mkdtempSync(join(tmpdir(), 'campus-content-'))
process.env.DB_PATH = join(temporaryDirectory, 'content-test.db')
process.env.NODE_ENV = 'test'
process.env.JWT_SECRET = 'campus-connect-test-jwt-secret'

const [{ default: app }, { default: db }, { seedAllData }] = await Promise.all([
  import('../src/app.js'),
  import('../src/config/db.js'),
  import('../db/seed.js'),
])

let server
let baseUrl
let studentToken
let facultyToken
let secondFacultyToken
let adminToken
let seededAnnouncementId
let seededEventId

async function login(email, password) {
  const response = await fetch(`${baseUrl}/api/auth/login`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email, password }),
  })
  return (await response.json()).token
}

async function request(path, method = 'GET', body, token = studentToken) {
  const response = await fetch(`${baseUrl}${path}`, {
    method,
    headers: {
      authorization: `Bearer ${token}`,
      ...(body === undefined ? {} : { 'content-type': 'application/json' }),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  return { response, body: await response.json() }
}

const eventInput = (overrides = {}) => ({
  title: 'Campus project workshop',
  description: 'A practical workshop for student projects.',
  venue: 'Innovation Lab',
  location_id: 'b-s-narayan-block',
  starts_at: '2032-06-10T10:00:00+05:30',
  ends_at: '2032-06-10T12:00:00+05:30',
  category: 'workshop',
  organizer: 'Computer Science Department',
  registration_url: 'https://example.com/register',
  ...overrides,
})

before(async () => {
  await seedAllData()
  seededAnnouncementId = db.prepare('SELECT id FROM announcements WHERE seed_key = ?').get('sample-announcement-pinned-notice').id
  seededEventId = db.prepare('SELECT id FROM events WHERE seed_key = ?').get('sample-event-workshop').id
  server = app.listen(0)
  await once(server, 'listening')
  baseUrl = `http://127.0.0.1:${server.address().port}`
  ;[studentToken, facultyToken, secondFacultyToken, adminToken] = await Promise.all([
    login('24ug1bycs1001@bmsit.in', 'Student@123'),
    login('mamatha@gmail.com', 'Faculty@123'),
    login('chandrashekhar@gmail.com', 'Faculty@123'),
    login('admin@bmsit.in', 'Admin@123'),
  ])
})

after(async () => {
  server.close()
  await once(server, 'close')
  db.close()
  rmSync(temporaryDirectory, { recursive: true, force: true })
})

test('announcements and events require authentication', async () => {
  for (const path of ['/api/announcements', '/api/events', '/api/events/bookmarks']) {
    const response = await fetch(`${baseUrl}${path}`)
    assert.equal(response.status, 401)
    assert.ok((await response.json()).error)
  }
})

test('students can read announcements and events with safe creator display fields', async () => {
  const announcements = await request('/api/announcements')
  const events = await request('/api/events')
  assert.equal(announcements.response.status, 200)
  assert.equal(events.response.status, 200)
  assert.ok(announcements.body.some((item) => item.id === seededAnnouncementId && item.author_name === 'Admin' && item.author_role === 'admin'))
  assert.ok(events.body.some((item) => item.id === seededEventId && item.creator_name === 'Admin' && typeof item.is_bookmarked === 'boolean'))
  const serialized = JSON.stringify([announcements.body, events.body])
  assert.equal(serialized.includes('password_hash'), false)
  assert.equal(serialized.includes('admin@bmsit.in'), false)
})

test('students receive 403 for announcement and event writes', async () => {
  const announcement = { title: 'Student announcement', body: 'A notice for this class.', category: 'general' }
  const writes = [
    request('/api/announcements', 'POST', announcement),
    request(`/api/announcements/${seededAnnouncementId}`, 'PUT', { title: 'Changed announcement' }),
    request(`/api/announcements/${seededAnnouncementId}`, 'DELETE'),
    request('/api/events', 'POST', eventInput()),
    request(`/api/events/${seededEventId}`, 'PUT', { title: 'Changed event' }),
    request(`/api/events/${seededEventId}`, 'DELETE'),
  ]
  const responses = await Promise.all(writes)
  assert.deepEqual(responses.map(({ response }) => response.status), [403, 403, 403, 403, 403, 403])
})

test('faculty can create and edit their own items but cannot edit another faculty member’s items', async () => {
  const announcementCreate = await request('/api/announcements', 'POST', {
    title: 'Faculty project update', body: 'Project presentations will use the regular class rooms.', category: 'class_update',
  }, facultyToken)
  assert.equal(announcementCreate.response.status, 201)
  const announcementId = announcementCreate.body.id
  const announcementEdit = await request(`/api/announcements/${announcementId}`, 'PUT', { title: 'Faculty project update revised' }, facultyToken)
  assert.equal(announcementEdit.response.status, 200)
  const otherAnnouncementEdit = await request(`/api/announcements/${announcementId}`, 'PUT', { title: 'Not yours' }, secondFacultyToken)
  assert.equal(otherAnnouncementEdit.response.status, 403)

  const eventCreate = await request('/api/events', 'POST', eventInput({ title: 'Faculty event ownership test' }), facultyToken)
  assert.equal(eventCreate.response.status, 201)
  const eventEdit = await request(`/api/events/${eventCreate.body.id}`, 'PUT', { title: 'Faculty event updated' }, facultyToken)
  assert.equal(eventEdit.response.status, 200)
  const otherEventEdit = await request(`/api/events/${eventCreate.body.id}`, 'PUT', { title: 'Not yours' }, secondFacultyToken)
  assert.equal(otherEventEdit.response.status, 403)
  const adminEventEdit = await request(`/api/events/${eventCreate.body.id}`, 'PUT', { title: 'Admin revised the event' }, adminToken)
  assert.equal(adminEventEdit.response.status, 200)
  const cancelled = await request(`/api/events/${eventCreate.body.id}`, 'PUT', { status: 'cancelled' }, adminToken)
  assert.equal(cancelled.response.status, 200)
  assert.equal(cancelled.body.status, 'cancelled')
})

test('only admins can pin announcements and admins can edit any item', async () => {
  const facultyPinned = await request('/api/announcements', 'POST', {
    title: 'Faculty pinned item', body: 'A faculty notice.', category: 'academic', is_pinned: true,
  }, facultyToken)
  assert.equal(facultyPinned.response.status, 403)

  const adminEdit = await request(`/api/announcements/${seededAnnouncementId}`, 'PUT', { is_pinned: false }, adminToken)
  assert.equal(adminEdit.response.status, 200)
  assert.equal(adminEdit.body.is_pinned, false)
  const adminPin = await request(`/api/announcements/${seededAnnouncementId}`, 'PUT', { is_pinned: true }, adminToken)
  assert.equal(adminPin.body.is_pinned, true)

  const facultyAnnouncement = await request('/api/announcements', 'POST', {
    title: 'Faculty item for admin edit', body: 'An owned notice.', category: 'general',
  }, facultyToken)
  const adminEditAny = await request(`/api/announcements/${facultyAnnouncement.body.id}`, 'PUT', { title: 'Admin revised this' }, adminToken)
  assert.equal(adminEditAny.response.status, 200)
})

test('invalid body values and unknown fields return 400 with an error message', async () => {
  const invalidAnnouncement = await request('/api/announcements', 'POST', {
    title: 'No', body: 'Body', category: 'general', extra: true,
  }, facultyToken)
  const invalidEvent = await request('/api/events', 'POST', eventInput({
    ends_at: '2032-06-10T09:00:00+05:30', registration_url: 'javascript:alert(1)',
  }), facultyToken)
  const invalidLocation = await request('/api/events', 'POST', eventInput({ location_id: 'missing-location' }), facultyToken)
  for (const result of [invalidAnnouncement, invalidEvent, invalidLocation]) {
    assert.equal(result.response.status, 400)
    assert.equal(typeof result.body.error, 'string')
  }
})

test('upcoming events exclude past events, sort soonest first, and honor limit', async () => {
  db.prepare(`UPDATE events SET starts_at = ?, ends_at = ? WHERE seed_key = ?`).run(
    '2000-01-01T10:00:00+05:30', '2000-01-01T11:00:00+05:30', 'sample-event-workshop',
  )
  const today = new Date()
  const futureOne = new Date(today.getTime() + 2 * 86400000).toISOString()
  const futureTwo = new Date(today.getTime() + 5 * 86400000).toISOString()
  for (const [title, startsAt] of [['Soonest test event', futureOne], ['Later test event', futureTwo]]) {
    await request('/api/events', 'POST', eventInput({ title, starts_at: startsAt, ends_at: null }), facultyToken)
  }
  const result = await request('/api/events?upcoming=true')
  assert.equal(result.response.status, 200)
  const customUpcoming = result.body.filter((event) => event.title.includes('test event'))
  assert.deepEqual(customUpcoming.map((event) => event.title), ['Soonest test event', 'Later test event'])
  assert.ok(!result.body.some((event) => event.id === seededEventId))
  const limited = await request('/api/events?upcoming=true&limit=2')
  assert.equal(limited.body.length, 2)
})

test('bookmark add/remove is idempotent and isolated to the current user', async () => {
  const firstAdd = await request(`/api/events/${seededEventId}/bookmark`, 'POST')
  const secondAdd = await request(`/api/events/${seededEventId}/bookmark`, 'POST')
  assert.equal(firstAdd.response.status, 200)
  assert.equal(secondAdd.response.status, 200)
  const eventForStudent = await request(`/api/events/${seededEventId}`)
  const eventForFaculty = await request(`/api/events/${seededEventId}`, 'GET', undefined, facultyToken)
  assert.equal(eventForStudent.body.is_bookmarked, true)
  assert.equal(eventForFaculty.body.is_bookmarked, false)
  const bookmarks = await request('/api/events/bookmarks')
  assert.ok(bookmarks.body.some((event) => event.id === seededEventId))
  assert.equal(bookmarks.response.status, 200)
  assert.ok(bookmarks.body.every((event) => event.is_bookmarked))
  await request(`/api/events/${seededEventId}/bookmark`, 'DELETE')
  const secondRemove = await request(`/api/events/${seededEventId}/bookmark`, 'DELETE')
  assert.equal(secondRemove.response.status, 200)
  assert.equal((await request(`/api/events/${seededEventId}`)).body.is_bookmarked, false)
})

test('soft-deleted content disappears from lists and reseeding leaves app-created rows unchanged', async () => {
  const createdAnnouncement = await request('/api/announcements', 'POST', {
    title: 'Keep this app announcement', body: 'Created in the application.', category: 'general',
  }, facultyToken)
  const createdEvent = await request('/api/events', 'POST', eventInput({ title: 'Keep this app event' }), facultyToken)
  await seedAllData() // The user-created rows have no seed_key and must not be rewritten.
  assert.equal(db.prepare('SELECT COUNT(*) AS count FROM announcements WHERE seed_key IS NOT NULL').get().count, 5)
  assert.equal(db.prepare('SELECT COUNT(*) AS count FROM events WHERE seed_key IS NOT NULL').get().count, 4)
  assert.equal(db.prepare('SELECT body FROM announcements WHERE id = ?').get(createdAnnouncement.body.id).body, 'Created in the application.')
  const stillThere = await request(`/api/events/${createdEvent.body.id}`, 'GET', undefined, adminToken)
  assert.equal(stillThere.body.title, 'Keep this app event')

  await request(`/api/announcements/${createdAnnouncement.body.id}`, 'DELETE', undefined, facultyToken)
  await request(`/api/events/${createdEvent.body.id}`, 'DELETE', undefined, facultyToken)
  const announcementList = await request('/api/announcements')
  const eventList = await request('/api/events')
  assert.ok(!announcementList.body.some((item) => item.id === createdAnnouncement.body.id))
  assert.ok(!eventList.body.some((item) => item.id === createdEvent.body.id))
})
