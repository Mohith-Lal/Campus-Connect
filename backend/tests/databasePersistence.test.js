import assert from 'node:assert/strict'
import { once } from 'node:events'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import process from 'node:process'
import { after, before, test } from 'node:test'
import { fileURLToPath } from 'node:url'
import Database from 'better-sqlite3'

const backendRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const temporaryDirectory = mkdtempSync(join(tmpdir(), 'campus-message-persistence-'))
const databasePath = join(temporaryDirectory, 'persistence-test.db')
process.env.DB_PATH = databasePath
process.env.NODE_ENV = 'test'
process.env.JWT_SECRET = 'campus-connect-persistence-test-secret'

const [{ default: app }, { default: db, resolveDatabasePath }, { seedAllData }] = await Promise.all([
  import('../src/app.js'),
  import('../src/config/db.js'),
  import('../db/seed.js'),
])

let server
let baseUrl
let dbConnectionOpen = true

async function request(path, method = 'GET', body, token) {
  const headers = {}
  if (token) headers.authorization = `Bearer ${token}`
  if (body !== undefined) headers['content-type'] = 'application/json'
  const response = await fetch(`${baseUrl}${path}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  return { response, body: await response.json() }
}

async function login(email, password) {
  const result = await request('/api/auth/login', 'POST', { email, password })
  assert.equal(result.response.status, 200)
  return result.body.token
}

function rowSnapshot() {
  return {
    users: db.prepare('SELECT id, email FROM users ORDER BY id').all(),
    faculty: db.prepare('SELECT id, user_id FROM faculty ORDER BY id').all(),
    conversations: db.prepare('SELECT id, student_id, faculty_user_id FROM conversations ORDER BY id').all(),
    messages: db.prepare('SELECT id, conversation_id, sender_id, body FROM messages ORDER BY id').all(),
  }
}

async function closeTestServer() {
  if (!server) return
  server.close()
  await once(server, 'close')
  server = null
}

before(async () => {
  await seedAllData()
  server = app.listen(0)
  await once(server, 'listening')
  baseUrl = `http://127.0.0.1:${server.address().port}`
})

after(async () => {
  await closeTestServer()
  if (dbConnectionOpen) db.close()
  rmSync(temporaryDirectory, { recursive: true, force: true })
})

test('relative DB_PATH resolves to the same backend file from different working directories', () => {
  const originalCwd = process.cwd()
  try {
    process.chdir(resolve(backendRoot, '..'))
    const pathFromRepositoryRoot = resolveDatabasePath('./db/campus.db')
    process.chdir(backendRoot)
    const pathFromBackend = resolveDatabasePath('./db/campus.db')

    assert.equal(pathFromRepositoryRoot, pathFromBackend)
    assert.equal(pathFromBackend, resolve(backendRoot, 'db', 'campus.db'))
  } finally {
    process.chdir(originalCwd)
  }
})

test('messages survive reseeding and reopening the SQLite connection in conversation order', async () => {
  const student = db.prepare('SELECT id FROM users WHERE email = ?').get('24ug1bycs1001@bmsit.in')
  const faculty = db.prepare(`
    SELECT f.id, f.user_id
    FROM faculty f JOIN users u ON u.id = f.user_id
    WHERE u.email = ?
  `).get('mamatha@gmail.com')
  const studentToken = await login('24ug1bycs1001@bmsit.in', 'Student@123')
  const conversationResult = await request(
    '/api/conversations',
    'POST',
    { facultyId: faculty.id },
    studentToken,
  )
  assert.equal(conversationResult.response.status, 201)
  const conversationId = conversationResult.body.id

  const sent = []
  for (const body of ['First saved message', 'Second saved message', 'Third saved message']) {
    const result = await request('/api/messages', 'POST', { conversationId, body }, studentToken)
    assert.equal(result.response.status, 201)
    sent.push(result.body)
  }

  const latestPage = await request(`/api/messages/${conversationId}?limit=2`, 'GET', undefined, studentToken)
  assert.deepEqual(latestPage.body.map((message) => message.body), [
    'Second saved message',
    'Third saved message',
  ])
  const earlierPage = await request(
    `/api/messages/${conversationId}?limit=2&before=${sent[1].id}`,
    'GET',
    undefined,
    studentToken,
  )
  assert.deepEqual(earlierPage.body.map((message) => message.body), ['First saved message'])

  const beforeSeed = rowSnapshot()
  await seedAllData()
  assert.deepEqual(rowSnapshot(), beforeSeed)

  await closeTestServer()
  db.close()
  dbConnectionOpen = false

  const reopenedDb = new Database(databasePath)
  reopenedDb.pragma('foreign_keys = ON')
  try {
    const savedConversation = reopenedDb.prepare(`
      SELECT id, student_id, faculty_user_id FROM conversations WHERE id = ?
    `).get(conversationId)
    const savedMessages = reopenedDb.prepare(`
      SELECT id, sender_id, body
      FROM messages
      WHERE conversation_id = ?
      ORDER BY created_at ASC, id ASC
    `).all(conversationId)

    assert.deepEqual(savedConversation, {
      id: conversationId,
      student_id: student.id,
      faculty_user_id: faculty.user_id,
    })
    assert.deepEqual(savedMessages.map(({ body }) => body), [
      'First saved message',
      'Second saved message',
      'Third saved message',
    ])
  } finally {
    reopenedDb.close()
  }
})
