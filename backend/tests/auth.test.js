import assert from 'node:assert/strict'
import { Buffer } from 'node:buffer'
import { once } from 'node:events'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import process from 'node:process'
import { after, before, test } from 'node:test'
import { getJwtSecret, JWT_SECRET_PLACEHOLDER } from '../src/config/auth.js'

const temporaryDirectory = mkdtempSync(join(tmpdir(), 'campus-auth-'))
process.env.DB_PATH = join(temporaryDirectory, 'auth-test.db')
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
let adminToken

async function readJson(response) {
  const body = await response.json()
  assert.equal(JSON.stringify(body).includes('password_hash'), false)
  return body
}

async function login(email, password) {
  const response = await fetch(`${baseUrl}/api/auth/login`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email, password }),
  })
  return { response, body: await readJson(response) }
}

before(async () => {
  await seedAllData()
  server = app.listen(0)
  await once(server, 'listening')
  baseUrl = `http://127.0.0.1:${server.address().port}`
  studentToken = (await login('24ug1bycs1001@bmsit.in', 'Student@123')).body.token
  adminToken = (await login('admin@bmsit.in', 'Admin@123')).body.token
})

after(async () => {
  server.close()
  await once(server, 'close')
  db.close()
  rmSync(temporaryDirectory, { recursive: true, force: true })
})

test('successful login returns a seven-day token and a public user', async () => {
  const { response, body } = await login('24UG1BYCS1001@BMSIT.IN', 'Student@123')
  const token = JSON.parse(Buffer.from(body.token.split('.')[1], 'base64url').toString())

  assert.equal(response.status, 200)
  assert.equal(body.user.email, '24ug1bycs1001@bmsit.in')
  assert.equal(body.user.role, 'student')
  assert.equal(token.exp - token.iat, 7 * 24 * 60 * 60)
  assert.equal('password_hash' in body.user, false)
})

test('faculty accounts use their seeded faculty role and password', async () => {
  const { response, body } = await login('mamatha@gmail.com', 'Faculty@123')

  assert.equal(response.status, 200)
  assert.equal(body.user.name, 'Prof. Mamatha M')
  assert.equal(body.user.role, 'faculty')
})

test('wrong passwords and unknown emails return the same generic error', async () => {
  const wrongPassword = await login('24ug1bycs1001@bmsit.in', 'not-the-password')
  const unknownEmail = await login('unknown@bmsit.in', 'not-the-password')

  assert.equal(wrongPassword.response.status, 401)
  assert.equal(unknownEmail.response.status, 401)
  assert.deepEqual(wrongPassword.body, unknownEmail.body)
  assert.deepEqual(wrongPassword.body, { error: 'Invalid email or password' })
})

test('protected endpoints reject missing tokens while public location reads remain accessible', async () => {
  const missingResponse = await fetch(`${baseUrl}/api/auth/me`)
  const missingBody = await readJson(missingResponse)
  const invalidResponse = await fetch(`${baseUrl}/api/locations`, {
    headers: { authorization: 'Bearer invalid.token.value' },
  })
  const invalidBody = await readJson(invalidResponse)

  assert.equal(missingResponse.status, 401)
  assert.equal(invalidResponse.status, 200)
  assert.ok(missingBody.error)
  assert.ok(Array.isArray(invalidBody))
})

test('students cannot create locations', async () => {
  const response = await fetch(`${baseUrl}/api/locations`, {
    method: 'POST',
    headers: {
      authorization: `Bearer ${studentToken}`,
      'content-type': 'application/json',
    },
    body: JSON.stringify({
      id: 'student-created-location',
      name: 'Student Location',
      category: 'Facilities',
      description: null,
      position: null,
      facilities: [],
    }),
  })
  const body = await readJson(response)

  assert.equal(response.status, 403)
  assert.ok(body.error)
})

test('admins can create locations', async () => {
  const response = await fetch(`${baseUrl}/api/locations`, {
    method: 'POST',
    headers: {
      authorization: `Bearer ${adminToken}`,
      'content-type': 'application/json',
    },
    body: JSON.stringify({
      id: 'admin-created-location',
      name: 'Admin Created Location',
      category: 'Facilities',
      description: 'Created by an admin.',
      position: [13.1, 77.5],
      facilities: ['water'],
    }),
  })
  const body = await readJson(response)

  assert.equal(response.status, 201)
  assert.equal(body.id, 'admin-created-location')
  assert.deepEqual(body.position, [13.1, 77.5])
})

test('GET /api/auth/me returns the authenticated public user', async () => {
  const response = await fetch(`${baseUrl}/api/auth/me`, {
    headers: { authorization: `Bearer ${studentToken}` },
  })
  const body = await readJson(response)

  assert.equal(response.status, 200)
  assert.equal(body.id > 0, true)
  assert.equal(body.email, '24ug1bycs1001@bmsit.in')
  assert.equal(body.name, 'Student 1001')
  assert.equal(body.role, 'student')
})

test('change-password updates the password and reseeding preserves it', async () => {
  const changeResponse = await fetch(`${baseUrl}/api/auth/change-password`, {
    method: 'POST',
    headers: {
      authorization: `Bearer ${studentToken}`,
      'content-type': 'application/json',
    },
    body: JSON.stringify({
      currentPassword: 'Student@123',
      newPassword: 'ChangedStudent@123',
    }),
  })
  const changeBody = await readJson(changeResponse)
  const oldPassword = await login('24ug1bycs1001@bmsit.in', 'Student@123')

  await seedAllData()
  const newPassword = await login('24ug1bycs1001@bmsit.in', 'ChangedStudent@123')

  assert.equal(changeResponse.status, 200)
  assert.deepEqual(changeBody, { status: 'ok' })
  assert.equal(oldPassword.response.status, 401)
  assert.equal(newPassword.response.status, 200)
})

test('the seeded account totals and password hashes are private', () => {
  assert.equal(db.prepare('SELECT COUNT(*) AS count FROM users').get().count, 74)
  const storedPassword = db.prepare('SELECT password_hash FROM users LIMIT 1').get().password_hash
  assert.ok(storedPassword.startsWith('$2'))
})

test('JWT configuration rejects missing secrets and production placeholders', () => {
  const originalSecret = process.env.JWT_SECRET
  const originalEnvironment = process.env.NODE_ENV
  delete process.env.JWT_SECRET
  process.env.NODE_ENV = 'development'
  assert.throws(getJwtSecret, /JWT_SECRET must be set/)

  process.env.JWT_SECRET = JWT_SECRET_PLACEHOLDER
  process.env.NODE_ENV = 'production'
  assert.throws(getJwtSecret, /must be changed before starting in production/)

  process.env.JWT_SECRET = originalSecret
  process.env.NODE_ENV = originalEnvironment
})
