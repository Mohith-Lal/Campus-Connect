import assert from 'node:assert/strict'
import { once } from 'node:events'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import process from 'node:process'
import { after, before, test } from 'node:test'

const temporaryDirectory = mkdtempSync(join(tmpdir(), 'campus-availability-'))
process.env.DB_PATH = join(temporaryDirectory, 'availability-test.db')
process.env.NODE_ENV = 'test'
process.env.JWT_SECRET = 'campus-connect-test-jwt-secret'

const [
  { default: app },
  { default: db },
  { seedAllData },
  { seedTimetable, timetableSeedEntries, timetableSeedKey, timetableSeedTitle },
  { getFacultyAvailability, getAllFacultyAvailability },
  { resolveRoomLocation },
] = await Promise.all([
  import('../src/app.js'),
  import('../src/config/db.js'),
  import('../db/seed.js'),
  import('../db/timetableSeed.js'),
  import('../src/services/availabilityService.js'),
  import('../src/config/roomLocations.js'),
])

let server
let baseUrl
let token
let facultyToken
let facultyIds

async function getJson(path) {
  const response = await fetch(`${baseUrl}${path}`, {
    headers: { authorization: `Bearer ${token}` },
  })
  return { response, body: await response.json() }
}

async function sendJson(path, method, body, authorization = token) {
  const response = await fetch(`${baseUrl}${path}`, {
    method,
    headers: { authorization: `Bearer ${authorization}`, 'content-type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  return { response, body: await response.json() }
}

function atPath(path, at) {
  return `${path}?at=${encodeURIComponent(at)}`
}

function facultyAvailabilityPath(id, at) {
  const path = `/api/faculty/${id}/availability`
  return at ? atPath(path, at) : path
}

async function getMemberAvailability(email, at) {
  return getJson(facultyAvailabilityPath(facultyIds[email], at))
}

async function login(email, password) {
  const response = await fetch(`${baseUrl}/api/auth/login`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email, password }),
  })
  return response.json()
}

before(async () => {
  await seedAllData()
  assert.equal(timetableSeedEntries.length, 22)

  const userIdByEmail = db.prepare('SELECT id FROM users WHERE email = ?')
  const facultyIdByUserId = db.prepare('SELECT id FROM faculty WHERE user_id = ?')
  facultyIds = Object.fromEntries(
    [
      'mamatha@gmail.com',
      'chandrashekhar@gmail.com',
      'geethapatil@gmail.com',
      'nagasushma@gmail.com',
      'saritha@gmail.com',
      'arnab@gmail.com',
    ].map((email) => [
      email,
      facultyIdByUserId.get(userIdByEmail.get(email).id).id,
    ]),
  )

  server = app.listen(0)
  await once(server, 'listening')
  baseUrl = `http://127.0.0.1:${server.address().port}`
  token = (await login('24ug1bycs1001@bmsit.in', 'Student@123')).token
  facultyToken = (await login('mamatha@gmail.com', 'Faculty@123')).token
})

after(async () => {
  server.close()
  await once(server, 'close')
  db.close()
  rmSync(temporaryDirectory, { recursive: true, force: true })
})

test('the real timetable is seeded as section 5N with the published heading', () => {
  assert.equal(
    timetableSeedTitle,
    '5th Sem B.E, Section N, Division 5, CSE, Class Room BSN-CR-101, W.E.F. 28-08-2026',
  )
  assert.equal(
    db.prepare('SELECT COUNT(*) AS count FROM timetable_entries WHERE seed_key = ?').get(timetableSeedKey).count,
    22,
  )
  assert.equal(
    db.prepare('SELECT COUNT(*) AS count FROM timetable_entries WHERE section <> ? AND seed_key = ?')
      .get('5N', timetableSeedKey).count,
    0,
  )
})

test('rerunning the timetable seed preserves user-created entries, overrides, and holidays', () => {
  const arnabId = facultyIds['arnab@gmail.com']
  const mamathaId = facultyIds['mamatha@gmail.com']
  const manualEntry = db.prepare(`
    INSERT INTO timetable_entries (
      faculty_id, section, subject, day_of_week, start_time, end_time, is_seeded
    ) VALUES (?, 'USER', 'User exception', 7, '12:00', '13:00', 0)
  `).run(arnabId)
  const override = db.prepare(`
    INSERT INTO availability_overrides (faculty_id, starts_at, ends_at, status, reason)
    VALUES (?, '2099-01-01T00:00:00.000Z', '2099-01-01T01:00:00.000Z', 'unavailable', 'User override')
  `).run(mamathaId)
  db.prepare(`
    INSERT INTO calendar_holidays (local_date, name)
    VALUES ('2099-01-01', 'User holiday')
  `).run()

  seedTimetable()

  assert.equal(
    db.prepare('SELECT COUNT(*) AS count FROM timetable_entries WHERE is_seeded = 1 AND seed_key = ?')
      .get(timetableSeedKey).count,
    22,
  )
  assert.equal(
    db.prepare('SELECT subject FROM timetable_entries WHERE id = ?').get(manualEntry.lastInsertRowid).subject,
    'User exception',
  )
  assert.equal(
    db.prepare('SELECT reason FROM availability_overrides WHERE id = ?').get(override.lastInsertRowid).reason,
    'User override',
  )
  assert.equal(db.prepare('SELECT name FROM calendar_holidays WHERE local_date = ?').get('2099-01-01').name, 'User holiday')
})

test('GET /api/faculty/:id/availability reports off-hours on Saturday with the next class', async () => {
  const { response, body } = await getMemberAvailability(
    'mamatha@gmail.com',
    '2026-08-29T12:00:00+05:30',
  )

  assert.equal(response.status, 200)
  assert.equal(body.status, 'off_hours')
  assert.equal(body.reason, 'Outside college hours')
  assert.deepEqual(body.nextClass, {
    date: '2026-08-31',
    day: 1,
    subject: 'TOC',
    start_time: '09:25',
    end_time: '10:20',
    room: 'BSN-CR-101',
  })
})

test('off-hours applies at 17:00 on weekdays and before 08:30', async () => {
  const afterHours = await getMemberAvailability(
    'mamatha@gmail.com',
    '2026-08-31T17:00:00+05:30',
  )
  const beforeHours = await getMemberAvailability(
    'mamatha@gmail.com',
    '2026-08-31T08:00:00+05:30',
  )

  assert.equal(afterHours.body.status, 'off_hours')
  assert.equal(afterHours.body.reason, 'Outside college hours')
  assert.equal(afterHours.body.nextClass.date, '2026-09-01')
  assert.equal(beforeHours.body.status, 'off_hours')
  assert.equal(beforeHours.body.nextClass.date, '2026-08-31')
  assert.equal(beforeHours.body.nextClass.start_time, '09:25')
})

test('the 10:20-10:40 break remains available', async () => {
  const { response, body } = await getMemberAvailability(
    'mamatha@gmail.com',
    '2026-08-31T10:30:00+05:30',
  )

  assert.equal(response.status, 200)
  assert.equal(body.status, 'available')
})

test('timetable entries identify the scheduled subject and room', async () => {
  const geetha = await getMemberAvailability(
    'geethapatil@gmail.com',
    '2026-08-31T14:00:00+05:30',
  )
  const mamatha = await getMemberAvailability(
    'mamatha@gmail.com',
    '2026-08-31T09:30:00+05:30',
  )
  const saritha = await getMemberAvailability(
    'saritha@gmail.com',
    '2026-08-31T08:45:00+05:30',
  )
  const arnab = await getMemberAvailability(
    'arnab@gmail.com',
    '2026-08-31T08:45:00+05:30',
  )

  assert.equal(geetha.body.status, 'in_class')
  assert.equal(geetha.body.subject, 'CN Lab')
  assert.equal(geetha.body.room, '307')
  assert.equal(mamatha.body.status, 'in_class')
  assert.equal(mamatha.body.subject, 'TOC')
  assert.equal(saritha.body.status, 'in_class')
  assert.equal(saritha.body.subject, 'Professional Elective (AI)')
  assert.equal(arnab.body.status, 'in_class')
  assert.equal(arnab.body.subject, 'Professional Elective')
})

test('GET /api/faculty/availability returns all current statuses', async () => {
  const { response, body } = await getJson(
    atPath('/api/faculty/availability', '2026-08-31T08:45:00+05:30'),
  )
  const byName = Object.fromEntries(body.map((member) => [member.name, member]))

  assert.equal(response.status, 200)
  assert.equal(byName['Prof. Saritha A K'].status, 'in_class')
  assert.equal(byName['Prof. Arnab Panda'].status, 'in_class')
})

test('the at query is honored outside production and invalid dates return 400', async () => {
  const honored = await getMemberAvailability(
    'mamatha@gmail.com',
    '2026-08-31T09:30:00+05:30',
  )
  const invalid = await getJson(atPath(
    `/api/faculty/${facultyIds['mamatha@gmail.com']}/availability`,
    'not-an-ISO-date',
  ))

  assert.equal(honored.body.status, 'in_class')
  assert.equal(invalid.response.status, 400)
  assert.ok(invalid.body.error)
})

test('production ignores a valid at query', async () => {
  process.env.NODE_ENV = 'production'
  try {
    const withAt = await getMemberAvailability(
      'mamatha@gmail.com',
      '2000-01-03T09:30:00+05:30',
    )
    const withoutAt = await getMemberAvailability('mamatha@gmail.com')

    assert.deepEqual(
      {
        status: withAt.body.status,
        reason: withAt.body.reason,
        subject: withAt.body.subject,
        room: withAt.body.room,
        nextClass: withAt.body.nextClass,
      },
      {
        status: withoutAt.body.status,
        reason: withoutAt.body.reason,
        subject: withoutAt.body.subject,
        room: withoutAt.body.room,
        nextClass: withoutAt.body.nextClass,
      },
    )
  } finally {
    process.env.NODE_ENV = 'test'
  }
})

test('production ignores at when a faculty override is created', async () => {
  const facultyId = facultyIds['mamatha@gmail.com']
  const simulatedPast = '2000-01-03T09:30:00+05:30'
  const beforeRequest = Date.now()
  process.env.NODE_ENV = 'production'
  try {
    const created = await sendJson(
      atPath('/api/faculty/availability/override', simulatedPast),
      'POST',
      { faculty_id: facultyId, status: 'available', duration: 30 },
      facultyToken,
    )
    const afterRequest = Date.now()

    assert.equal(created.response.status, 201)
    assert.ok(Date.parse(created.body.starts_at) >= beforeRequest - 2_000)
    assert.ok(Date.parse(created.body.starts_at) <= afterRequest + 2_000)
    await sendJson(`/api/faculty/${facultyId}/availability/override`, 'DELETE', undefined, facultyToken)
  } finally {
    process.env.NODE_ENV = 'test'
  }
})

test('availability destinations resolve mapped classes and retain unmapped room labels', async () => {
  const mondayAt0930 = new Date('2026-08-31T04:00:00.000Z')
  const mondayAt1400 = new Date('2026-08-31T08:30:00.000Z')
  const mamathaId = facultyIds['mamatha@gmail.com']
  const geethaId = facultyIds['geethapatil@gmail.com']
  const nagaId = facultyIds['nagasushma@gmail.com']

  assert.deepEqual(
    getFacultyAvailability(mamathaId, mondayAt0930).destination,
    {
      kind: 'class',
      label: 'TOC in BSN-CR-101',
      room: 'BSN-CR-101',
      locationId: 'b-s-narayan-block',
    },
  )
  const mamathaResponse = await getMemberAvailability(
    'mamatha@gmail.com',
    '2026-08-31T09:30:00+05:30',
  )
  assert.equal(mamathaResponse.response.status, 200)
  assert.deepEqual(
    mamathaResponse.body.destination,
    getFacultyAvailability(mamathaId, mondayAt0930).destination,
  )
  assert.deepEqual(
    getFacultyAvailability(geethaId, mondayAt1400).destination,
    {
      kind: 'class',
      label: 'CN Lab in 307',
      room: '307',
      locationId: null,
    },
  )

  const freeNaga = getFacultyAvailability(nagaId, mondayAt0930)
  assert.equal(freeNaga.status, 'available')
  assert.deepEqual(freeNaga.destination, {
    kind: 'staff_room',
    label: 'Lab Block, 6th Floor (Staff Room)',
    room: 'Lab Block, 6th Floor (Staff Room)',
    locationId: null,
  })
  assert.equal(resolveRoomLocation('  bSn-cR-101  '), 'b-s-narayan-block')
  assert.equal(resolveRoomLocation('Unknown Room'), null)

  const allFaculty = getAllFacultyAvailability(mondayAt0930)
  assert.deepEqual(
    allFaculty.find((faculty) => faculty.faculty_id === mamathaId).destination,
    getFacultyAvailability(mamathaId, mondayAt0930).destination,
  )
  const allResponse = await getJson(
    atPath('/api/faculty/availability', '2026-08-31T09:30:00+05:30'),
  )
  assert.equal(allResponse.response.status, 200)
  assert.deepEqual(
    allResponse.body.find((faculty) => faculty.faculty_id === mamathaId).destination,
    getFacultyAvailability(mamathaId, mondayAt0930).destination,
  )
})

test('active overrides take priority over holidays and scheduled classes', async () => {
  const mamathaId = facultyIds['mamatha@gmail.com']
  db.prepare(`
    INSERT INTO calendar_holidays (local_date, name)
    VALUES ('2026-08-31', 'Test holiday')
  `).run()
  const override = db.prepare(`
    INSERT INTO availability_overrides (faculty_id, starts_at, ends_at, status, reason)
    VALUES (?, '2026-08-31T03:00:00.000Z', '2026-08-31T05:00:00.000Z', 'available', 'Approved leave')
  `).run(mamathaId)

  const overridden = await getMemberAvailability(
    'mamatha@gmail.com',
    '2026-08-31T09:30:00+05:30',
  )
  db.prepare('UPDATE availability_overrides SET is_active = 0 WHERE id = ?').run(override.lastInsertRowid)
  const holiday = await getMemberAvailability(
    'mamatha@gmail.com',
    '2026-08-31T09:30:00+05:30',
  )

  assert.equal(overridden.body.status, 'available')
  assert.equal(overridden.body.reason, 'Approved leave')
  assert.equal(overridden.body.source, 'override')
  assert.equal(overridden.body.override.status, 'available')
  assert.equal(overridden.body.destination.kind, 'staff_room')
  assert.equal(holiday.body.status, 'holiday')
  assert.equal(holiday.body.reason, 'Test holiday')
  db.prepare("DELETE FROM calendar_holidays WHERE local_date = '2026-08-31'").run()
})

test('faculty can fetch their timetable and manage their own availability override', async () => {
  const mamathaId = facultyIds['mamatha@gmail.com']
  const timetable = await getJson(`/api/timetable/${mamathaId}`)
  assert.equal(timetable.response.status, 200)
  assert.ok(timetable.body.some((entry) => entry.subject === 'TOC' && entry.day_of_week === 1))

  const until = new Date(Date.now() + 60 * 60 * 1000).toISOString()
  const override = await sendJson('/api/faculty/availability/override', 'POST', {
    faculty_id: mamathaId,
    status: 'unavailable',
    reason: 'Test appointment',
    until,
  }, facultyToken)
  assert.equal(override.response.status, 201)
  assert.equal(override.body.status, 'unavailable')
  assert.equal(override.body.reason, 'Test appointment')

  const current = await fetch(`${baseUrl}/api/faculty/${mamathaId}/availability`, {
    headers: { authorization: `Bearer ${facultyToken}` },
  })
  const currentBody = await current.json()
  assert.equal(currentBody.status, 'unavailable')
  assert.equal(currentBody.until, until)

  const cleared = await sendJson(`/api/faculty/${mamathaId}/availability/override`, 'DELETE', undefined, facultyToken)
  assert.equal(cleared.response.status, 200)
  assert.equal(cleared.body.status, 'ok')
})

test('students cannot create availability overrides', async () => {
  const response = await sendJson('/api/faculty/availability/override', 'POST', {
    faculty_id: facultyIds['mamatha@gmail.com'],
    status: 'unavailable',
    reason: '',
    until: new Date(Date.now() + 60 * 60 * 1000).toISOString(),
  })
  assert.equal(response.response.status, 403)
})

test('faculty can mark themselves available until their running class ends', async () => {
  const mamathaId = facultyIds['mamatha@gmail.com']
  db.prepare('UPDATE availability_overrides SET is_active = 0 WHERE faculty_id = ?').run(mamathaId)
  const at = '2026-08-31T09:30:00+05:30'
  const created = await sendJson(atPath('/api/faculty/availability/override', at), 'POST', {
    faculty_id: mamathaId,
    status: 'available',
    reason: 'Class cancelled',
    duration: 'class_end',
  }, facultyToken)

  assert.equal(created.response.status, 201)
  assert.equal(created.body.ends_at, '2026-08-31T04:50:00.000Z')

  const current = await getMemberAvailability('mamatha@gmail.com', at)
  assert.equal(current.body.status, 'available')
  assert.equal(current.body.source, 'override')
  assert.equal(current.body.override.status, 'available')
  assert.equal(current.body.override.reason, 'Class cancelled')
  assert.equal(current.body.override.created_by_name, 'Prof. Mamatha M')
  assert.deepEqual(current.body.destination, {
    kind: 'staff_room',
    label: 'Lab Block, 6th Floor (Staff Room)',
    room: 'Lab Block, 6th Floor (Staff Room)',
    locationId: null,
  })

  const all = await getJson(atPath('/api/faculty/availability', at))
  const inAll = all.body.find((member) => member.faculty_id === mamathaId)
  assert.equal(inAll.source, 'override')
  assert.equal(inAll.override.id, created.body.id)

  const afterClass = await getMemberAvailability(
    'mamatha@gmail.com',
    '2026-08-31T10:20:01+05:30',
  )
  assert.equal(afterClass.body.status, 'available')
  assert.equal(afterClass.body.source, 'timetable')
  assert.equal(afterClass.body.override, undefined)
  db.prepare('UPDATE availability_overrides SET is_active = 0 WHERE faculty_id = ?').run(mamathaId)
})

test('class_end is rejected when no class is currently running', async () => {
  const mamathaId = facultyIds['mamatha@gmail.com']
  const response = await sendJson(
    atPath('/api/faculty/availability/override', '2026-08-31T10:30:00+05:30'),
    'POST',
    {
      faculty_id: mamathaId,
      status: 'available',
      duration: 'class_end',
    },
    facultyToken,
  )

  assert.equal(response.response.status, 400)
  assert.match(response.body.error, /no class is currently running/i)
})

test('rest_of_day and minute durations use the requested Asia/Kolkata time', async () => {
  const mamathaId = facultyIds['mamatha@gmail.com']
  db.prepare('UPDATE availability_overrides SET is_active = 0 WHERE faculty_id = ?').run(mamathaId)
  const at = '2026-08-31T09:30:00+05:30'

  const minutes = await sendJson(atPath('/api/faculty/availability/override', at), 'POST', {
    faculty_id: mamathaId,
    status: 'unavailable',
    duration: 90,
  }, facultyToken)
  assert.equal(minutes.response.status, 201)
  assert.equal(minutes.body.ends_at, '2026-08-31T05:30:00.000Z')

  const restOfDay = await sendJson(atPath('/api/faculty/availability/override', at), 'POST', {
    faculty_id: mamathaId,
    status: 'unavailable',
    duration: 'rest_of_day',
  }, facultyToken)
  assert.equal(restOfDay.response.status, 201)
  assert.equal(restOfDay.body.ends_at, '2026-08-31T18:29:00.000Z')
  db.prepare('UPDATE availability_overrides SET is_active = 0 WHERE faculty_id = ?').run(mamathaId)
})

test('creating a second override deactivates the first', async () => {
  const mamathaId = facultyIds['mamatha@gmail.com']
  db.prepare('UPDATE availability_overrides SET is_active = 0 WHERE faculty_id = ?').run(mamathaId)
  const path = atPath('/api/faculty/availability/override', '2026-08-31T09:30:00+05:30')
  const first = await sendJson(path, 'POST', {
    faculty_id: mamathaId,
    status: 'available',
    duration: 60,
  }, facultyToken)
  const second = await sendJson(path, 'POST', {
    faculty_id: mamathaId,
    status: 'unavailable',
    duration: 120,
  }, facultyToken)
  const active = db.prepare(`
    SELECT id FROM availability_overrides WHERE faculty_id = ? AND is_active = 1
  `).all(mamathaId)

  assert.equal(first.response.status, 201)
  assert.equal(second.response.status, 201)
  assert.deepEqual(active.map((entry) => entry.id), [second.body.id])
  db.prepare('UPDATE availability_overrides SET is_active = 0 WHERE faculty_id = ?').run(mamathaId)
})

test('clearing an override restores timetable availability', async () => {
  const mamathaId = facultyIds['mamatha@gmail.com']
  db.prepare('UPDATE availability_overrides SET is_active = 0 WHERE faculty_id = ?').run(mamathaId)
  const at = '2026-08-31T09:30:00+05:30'
  const created = await sendJson(atPath('/api/faculty/availability/override', at), 'POST', {
    faculty_id: mamathaId,
    status: 'available',
    duration: 'class_end',
  }, facultyToken)
  assert.equal(created.response.status, 201)

  const cleared = await sendJson(`/api/faculty/${mamathaId}/availability/override`, 'DELETE', undefined, facultyToken)
  const restored = await getMemberAvailability('mamatha@gmail.com', at)

  assert.equal(cleared.response.status, 200)
  assert.equal(restored.body.status, 'in_class')
  assert.equal(restored.body.source, 'timetable')
})

test('faculty and students cannot manage another faculty member’s override', async () => {
  const mamathaId = facultyIds['mamatha@gmail.com']
  const geethaId = facultyIds['geethapatil@gmail.com']
  db.prepare('UPDATE availability_overrides SET is_active = 0 WHERE faculty_id = ?').run(geethaId)
  db.prepare(`
    INSERT INTO availability_overrides (faculty_id, starts_at, ends_at, status, reason)
    VALUES (?, '2026-08-31T03:00:00.000Z', '2026-08-31T04:00:00.000Z', 'unavailable', 'Existing')
  `).run(geethaId)

  const facultyCreate = await sendJson('/api/faculty/availability/override', 'POST', {
    faculty_id: geethaId,
    status: 'available',
    duration: 60,
  }, facultyToken)
  const facultyClear = await sendJson(
    `/api/faculty/${geethaId}/availability/override`,
    'DELETE',
    undefined,
    facultyToken,
  )
  const studentCreate = await sendJson('/api/faculty/availability/override', 'POST', {
    faculty_id: mamathaId,
    status: 'available',
    duration: 60,
  })
  const studentClear = await sendJson(
    `/api/faculty/${geethaId}/availability/override`,
    'DELETE',
  )

  assert.equal(facultyCreate.response.status, 403)
  assert.equal(facultyClear.response.status, 403)
  assert.equal(studentCreate.response.status, 403)
  assert.equal(studentClear.response.status, 403)
  db.prepare('UPDATE availability_overrides SET is_active = 0 WHERE faculty_id = ?').run(geethaId)
})

test('override requests require exactly one valid duration or end time', async () => {
  const mamathaId = facultyIds['mamatha@gmail.com']
  const base = {
    faculty_id: mamathaId,
    status: 'available',
  }
  const neither = await sendJson('/api/faculty/availability/override', 'POST', base, facultyToken)
  const both = await sendJson('/api/faculty/availability/override', 'POST', {
    ...base,
    duration: 60,
    ends_at: new Date(Date.now() + 60 * 60 * 1000).toISOString(),
  }, facultyToken)
  const invalidDuration = await sendJson('/api/faculty/availability/override', 'POST', {
    ...base,
    duration: 4,
  }, facultyToken)

  assert.equal(neither.response.status, 400)
  assert.equal(both.response.status, 400)
  assert.equal(invalidDuration.response.status, 400)
})
