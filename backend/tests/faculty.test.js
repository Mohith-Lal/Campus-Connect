import assert from 'node:assert/strict'
import { once } from 'node:events'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import process from 'node:process'
import { after, before, test } from 'node:test'

const temporaryDirectory = mkdtempSync(join(tmpdir(), 'campus-faculty-'))
process.env.DB_PATH = join(temporaryDirectory, 'faculty-test.db')
process.env.NODE_ENV = 'test'
process.env.JWT_SECRET = 'campus-connect-test-jwt-secret'

const [{ default: app }, { default: db }, { facultyDirectoryDetails, seedAllData }] = await Promise.all([
  import('../src/app.js'),
  import('../src/config/db.js'),
  import('../db/seed.js'),
])

let server
let baseUrl
let studentToken
let adminToken
let existingProfileId
let extraFacultyUserId
let createdProfileId

async function readJson(response) {
  const body = await response.json()
  const serialized = JSON.stringify(body)
  assert.equal(serialized.includes('password_hash'), false)
  assert.equal(serialized.includes('"email"'), false)
  return body
}

function authHeaders(token, json = false) {
  return {
    authorization: `Bearer ${token}`,
    ...(json ? { 'content-type': 'application/json' } : {}),
  }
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
  const member = db.prepare(
    'SELECT id FROM faculty WHERE user_id = (SELECT id FROM users WHERE email = ?)',
  ).get('chandrashekhar@gmail.com')
  existingProfileId = member.id
  const userResult = db.prepare(`
    INSERT INTO users (email, name, password_hash, role)
    VALUES (?, ?, ?, 'faculty')
  `).run('extra.faculty@bmsit.in', 'Extra Faculty', 'test-only-password-hash')
  extraFacultyUserId = Number(userResult.lastInsertRowid)

  server = app.listen(0)
  await once(server, 'listening')
  baseUrl = `http://127.0.0.1:${server.address().port}`
  studentToken = (await login('24ug1bycs1001@bmsit.in', 'Student@123')).token
  adminToken = (await login('admin@bmsit.in', 'Admin@123')).token
})

after(async () => {
  server.close()
  await once(server, 'close')
  db.close()
  rmSync(temporaryDirectory, { recursive: true, force: true })
})

test('unauthenticated faculty requests return 401', async () => {
  const response = await fetch(`${baseUrl}/api/faculty`)
  const body = await readJson(response)

  assert.equal(response.status, 401)
  assert.ok(body.error)
})

test('students can list and view faculty without receiving user data', async () => {
  const listResponse = await fetch(`${baseUrl}/api/faculty`, {
    headers: authHeaders(studentToken),
  })
  const members = await readJson(listResponse)
  const member = members.find(({ id }) => id === existingProfileId)
  const detailResponse = await fetch(`${baseUrl}/api/faculty/${existingProfileId}`, {
    headers: authHeaders(studentToken),
  })
  const detail = await readJson(detailResponse)

  assert.equal(listResponse.status, 200)
  assert.equal(members.length, 6)
  assert.ok(member.user_id)
  assert.ok(Array.isArray(member.subjects))
  assert.equal(detailResponse.status, 200)
  assert.equal(detail.id, existingProfileId)
  assert.equal(detail.name, 'Chandrashekhar')
})

test('students receive 403 for faculty POST, PUT, and DELETE', async () => {
  const createResponse = await fetch(`${baseUrl}/api/faculty`, {
    method: 'POST',
    headers: authHeaders(studentToken, true),
    body: JSON.stringify({ user_id: extraFacultyUserId, name: 'No Access' }),
  })
  const updateResponse = await fetch(`${baseUrl}/api/faculty/${existingProfileId}`, {
    method: 'PUT',
    headers: authHeaders(studentToken, true),
    body: JSON.stringify({
      name: 'No Access',
      designation: null,
      department: 'Computer Science',
      subjects: [],
      staff_room: null,
      phone: null,
      photo_url: null,
    }),
  })
  const deleteResponse = await fetch(`${baseUrl}/api/faculty/${existingProfileId}`, {
    method: 'DELETE',
    headers: authHeaders(studentToken),
  })

  assert.equal(createResponse.status, 403)
  assert.equal(updateResponse.status, 403)
  assert.equal(deleteResponse.status, 403)
  await readJson(createResponse)
  await readJson(updateResponse)
  await readJson(deleteResponse)
})

test('admins can create and update faculty profiles', async () => {
  const createResponse = await fetch(`${baseUrl}/api/faculty`, {
    method: 'POST',
    headers: authHeaders(adminToken, true),
    body: JSON.stringify({
      user_id: extraFacultyUserId,
      name: 'Ada Example',
      designation: null,
      subjects: [],
    }),
  })
  const created = await readJson(createResponse)
  createdProfileId = created.id

  const updateResponse = await fetch(`${baseUrl}/api/faculty/${createdProfileId}`, {
    method: 'PUT',
    headers: authHeaders(adminToken, true),
    body: JSON.stringify({
      name: 'Dr. Ada Example',
      designation: 'Senior Lecturer',
      department: 'Computer Science',
      subjects: ['Algorithms', 'Data Structures'],
      staff_room: 'Room 204',
      phone: '+91 98765 43210',
      photo_url: 'https://example.com/ada.jpg',
    }),
  })
  const updated = await readJson(updateResponse)

  assert.equal(createResponse.status, 201)
  assert.equal(created.user_id, extraFacultyUserId)
  assert.ok(Array.isArray(created.subjects))
  assert.equal(updateResponse.status, 200)
  assert.equal(updated.name, 'Dr. Ada Example')
  assert.deepEqual(updated.subjects, ['Algorithms', 'Data Structures'])
})

test('faculty search is case-insensitive across names, designation, and subjects', async () => {
  const nameResponse = await fetch(`${baseUrl}/api/faculty?q=CHANDRA`, {
    headers: authHeaders(studentToken),
  })
  const nameResults = await readJson(nameResponse)
  const designationResponse = await fetch(`${baseUrl}/api/faculty?q=LECTURER`, {
    headers: authHeaders(studentToken),
  })
  const designationResults = await readJson(designationResponse)
  const subjectResponse = await fetch(`${baseUrl}/api/faculty?q=ALGORITHMS`, {
    headers: authHeaders(studentToken),
  })
  const subjectResults = await readJson(subjectResponse)

  assert.deepEqual(nameResults.map(({ name }) => name), ['Chandrashekhar'])
  assert.deepEqual(designationResults.map(({ id }) => id), [createdProfileId])
  assert.deepEqual(subjectResults.map(({ id }) => id), [createdProfileId])
})

test('rerunning the seed applies configured faculty details and preserves blank fields', async () => {
  const user = db.prepare('SELECT id FROM users WHERE email = ?').get('mamatha@gmail.com')
  db.prepare(`
    UPDATE users SET name = ? WHERE id = ?
  `).run('Old Mamatha Name', user.id)
  db.prepare(`
    UPDATE faculty
    SET designation = ?, subjects = ?, staff_room = ?, phone = ?, photo_url = ?
    WHERE user_id = ?
  `).run('Associate Professor', '["Databases"]', 'Room 105', '555-0101', '/mamatha.jpg', user.id)

  const seedRecord = facultyDirectoryDetails.find(
    ({ email }) => email === 'mamatha@gmail.com',
  )
  const originalName = seedRecord.name
  seedRecord.name = 'Mamatha Directory Name'
  try {
    await seedAllData()
  } finally {
    seedRecord.name = originalName
  }

  const profile = db.prepare(`
    SELECT name, designation, subjects, staff_room, phone, photo_url
    FROM faculty
    WHERE user_id = ?
  `).get(user.id)
  const updatedUser = db.prepare('SELECT name FROM users WHERE id = ?').get(user.id)
  assert.equal(profile.name, 'Mamatha Directory Name')
  assert.equal(updatedUser.name, 'Mamatha Directory Name')
  assert.equal(profile.designation, 'Assistant Professor')
  assert.deepEqual(JSON.parse(profile.subjects), ['TOC'])
  assert.equal(profile.staff_room, 'Lab Block, 6th Floor (Staff Room)')
  assert.equal(profile.phone, '555-0101')
  assert.equal(profile.photo_url, '/mamatha.jpg')
})

test('admins can soft-delete faculty, and deleted or unknown ids return 404', async () => {
  const deleteResponse = await fetch(`${baseUrl}/api/faculty/${createdProfileId}`, {
    method: 'DELETE',
    headers: authHeaders(adminToken),
  })
  const deleteBody = await readJson(deleteResponse)
  const detailResponse = await fetch(`${baseUrl}/api/faculty/${createdProfileId}`, {
    headers: authHeaders(studentToken),
  })
  const detailBody = await readJson(detailResponse)
  const missingResponse = await fetch(`${baseUrl}/api/faculty/999999`, {
    headers: authHeaders(studentToken),
  })
  const missingBody = await readJson(missingResponse)

  assert.equal(deleteResponse.status, 200)
  assert.deepEqual(deleteBody, { status: 'ok' })
  assert.equal(db.prepare('SELECT is_active FROM faculty WHERE id = ?').get(createdProfileId).is_active, 0)
  assert.equal(detailResponse.status, 404)
  assert.equal(missingResponse.status, 404)
  assert.ok(detailBody.error)
  assert.ok(missingBody.error)
})
