import assert from 'node:assert/strict'
import { once } from 'node:events'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import process from 'node:process'
import { after, before, test } from 'node:test'

const temporaryDirectory = mkdtempSync(join(tmpdir(), 'campus-messages-'))
process.env.DB_PATH = join(temporaryDirectory, 'messages-test.db')
process.env.NODE_ENV = 'test'
process.env.JWT_SECRET = 'campus-connect-test-jwt-secret'

const [{ default: app }, { default: db }, { seedAllData }] = await Promise.all([
  import('../src/app.js'),
  import('../src/config/db.js'),
  import('../db/seed.js'),
])

let server
let baseUrl
let tokens
let userIds
let facultyIds
let mainConversationId
let secondConversationId
let secondConversationMessageId

function assertPrivateMessageResponse(body) {
  const serialized = JSON.stringify(body)
  assert.equal(serialized.includes('password_hash'), false)
  assert.equal(serialized.includes('@'), false)
}

async function login(email, password) {
  const response = await fetch(`${baseUrl}/api/auth/login`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email, password }),
  })
  return (await response.json()).token
}

async function request(path, method = 'GET', body, token) {
  const headers = {}
  if (token) headers.authorization = `Bearer ${token}`
  if (body !== undefined) headers['content-type'] = 'application/json'
  const response = await fetch(`${baseUrl}${path}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  const result = await response.json()
  assertPrivateMessageResponse(result)
  return { response, body: result }
}

before(async () => {
  await seedAllData()
  server = app.listen(0)
  await once(server, 'listening')
  baseUrl = `http://127.0.0.1:${server.address().port}`

  const userIdByEmail = db.prepare('SELECT id FROM users WHERE email = ?')
  userIds = Object.fromEntries(
    ['24ug1bycs1001@bmsit.in', '24ug1bycs1007@bmsit.in', '24ug1bycs1008@bmsit.in', 'admin@bmsit.in']
      .map((email) => [email, userIdByEmail.get(email).id]),
  )
  const facultyIdByEmail = db.prepare(`
    SELECT f.id
    FROM faculty f
    JOIN users u ON u.id = f.user_id
    WHERE u.email = ?
  `)
  facultyIds = Object.fromEntries(
    ['mamatha@gmail.com', 'geethapatil@gmail.com']
      .map((email) => [email, facultyIdByEmail.get(email).id]),
  )
  tokens = {
    studentA: await login('24ug1bycs1001@bmsit.in', 'Student@123'),
    studentB: await login('24ug1bycs1007@bmsit.in', 'Student@123'),
    studentC: await login('24ug1bycs1008@bmsit.in', 'Student@123'),
    facultyX: await login('mamatha@gmail.com', 'Faculty@123'),
    facultyY: await login('geethapatil@gmail.com', 'Faculty@123'),
    admin: await login('admin@bmsit.in', 'Admin@123'),
  }
})

after(async () => {
  server.close()
  await once(server, 'close')
  db.close()
  rmSync(temporaryDirectory, { recursive: true, force: true })
})

test('messaging routes require authentication', async () => {
  const paths = [
    ['/api/conversations', 'GET'],
    ['/api/conversations', 'POST', { facultyId: facultyIds['mamatha@gmail.com'] }],
    ['/api/messages/unread-count', 'GET'],
    ['/api/messages/1', 'GET'],
    ['/api/messages', 'POST', { conversationId: 1, body: 'Hello' }],
  ]

  for (const [path, method, body] of paths) {
    const { response } = await request(path, method, body)
    assert.equal(response.status, 401)
  }
})

test('students start one idempotent conversation with a faculty member', async () => {
  const path = '/api/conversations'
  const input = { facultyId: facultyIds['mamatha@gmail.com'] }
  const first = await request(path, 'POST', input, tokens.studentA)
  const second = await request(path, 'POST', input, tokens.studentA)
  mainConversationId = first.body.id

  assert.equal(first.response.status, 201)
  assert.equal(second.response.status, 200)
  assert.equal(second.body.id, first.body.id)
  assert.deepEqual(first.body.other_person, { name: 'Prof. Mamatha M', role: 'faculty' })
  assert.equal(first.body.unread_count, 0)
  assert.equal(first.body.last_message_preview, null)
})

test('students cannot start conversations with students or admins, and faculty cannot start them', async () => {
  const studentTarget = await request('/api/conversations', 'POST', {
    facultyId: userIds['24ug1bycs1007@bmsit.in'],
  }, tokens.studentA)
  const adminTarget = await request('/api/conversations', 'POST', {
    facultyId: userIds['admin@bmsit.in'],
  }, tokens.studentA)
  const facultyStart = await request('/api/conversations', 'POST', {
    facultyId: facultyIds['geethapatil@gmail.com'],
  }, tokens.facultyX)

  assert.equal(studentTarget.response.status, 404)
  assert.equal(adminTarget.response.status, 404)
  assert.equal(facultyStart.response.status, 403)
})

test('members can read and send messages, in oldest-first order with paging', async () => {
  const first = await request('/api/messages', 'POST', {
    conversationId: mainConversationId,
    body: '  First message  ',
  }, tokens.studentA)
  const second = await request('/api/messages', 'POST', {
    conversationId: mainConversationId,
    body: 'Second message',
  }, tokens.studentA)
  const all = await request(`/api/messages/${mainConversationId}`, 'GET', undefined, tokens.facultyX)
  const firstPage = await request(`/api/messages/${mainConversationId}?limit=1`, 'GET', undefined, tokens.facultyX)
  const olderPage = await request(
    `/api/messages/${mainConversationId}?before=${second.body.id}`,
    'GET',
    undefined,
    tokens.facultyX,
  )
  const conversations = await request('/api/conversations', 'GET', undefined, tokens.facultyX)
  const conversation = conversations.body.find((entry) => entry.id === mainConversationId)

  assert.equal(first.response.status, 201)
  assert.equal(first.body.body, 'First message')
  assert.deepEqual(all.body.map((message) => message.body), ['First message', 'Second message'])
  assert.deepEqual(firstPage.body.map((message) => message.id), [second.body.id])
  assert.deepEqual(olderPage.body.map((message) => message.id), [first.body.id])
  assert.equal(conversation.last_message_preview, 'Second message')
  assert.ok(conversation.last_message_at)
  assert.equal(conversation.unread_count, 2)

  await request('/api/messages', 'POST', {
    conversationId: mainConversationId,
    body: 'P'.repeat(100),
  }, tokens.studentA)
  const preview = await request('/api/conversations', 'GET', undefined, tokens.facultyX)
  assert.equal(
    preview.body.find((entry) => entry.id === mainConversationId).last_message_preview,
    'P'.repeat(80),
  )
})

test('unread counts track only received messages and read endpoints clear them', async () => {
  const studentOwnCount = await request('/api/messages/unread-count', 'GET', undefined, tokens.studentA)
  const facultyCount = await request('/api/messages/unread-count', 'GET', undefined, tokens.facultyX)
  const messages = await request(`/api/messages/${mainConversationId}`, 'GET', undefined, tokens.facultyX)
  const incomingMessage = messages.body[0]

  assert.equal(studentOwnCount.response.status, 200)
  assert.deepEqual(studentOwnCount.body, { unread_count: 0 })
  assert.deepEqual(facultyCount.body, { unread_count: 3 })

  const singleRead = await request(
    `/api/messages/${incomingMessage.id}/read`,
    'PUT',
    {},
    tokens.facultyX,
  )
  assert.equal(singleRead.response.status, 200)
  const afterSingleRead = await request('/api/messages/unread-count', 'GET', undefined, tokens.facultyX)
  assert.deepEqual(afterSingleRead.body, { unread_count: 2 })

  const ownMessageRead = await request(
    `/api/messages/${incomingMessage.id}/read`,
    'PUT',
    {},
    tokens.studentA,
  )
  assert.equal(ownMessageRead.response.status, 404)

  const conversationRead = await request(
    `/api/conversations/${mainConversationId}/read`,
    'PUT',
    {},
    tokens.facultyX,
  )
  assert.equal(conversationRead.response.status, 200)
  const afterConversationRead = await request('/api/messages/unread-count', 'GET', undefined, tokens.facultyX)
  assert.deepEqual(afterConversationRead.body, { unread_count: 0 })

  const reply = await request('/api/messages', 'POST', {
    conversationId: mainConversationId,
    body: 'Reply from faculty',
  }, tokens.facultyX)
  const studentUnread = await request('/api/messages/unread-count', 'GET', undefined, tokens.studentA)
  assert.deepEqual(studentUnread.body, { unread_count: 1 })

  const replyRead = await request(`/api/messages/${reply.body.id}/read`, 'PUT', {}, tokens.studentA)
  assert.equal(replyRead.response.status, 200)
  const studentReadCount = await request('/api/messages/unread-count', 'GET', undefined, tokens.studentA)
  assert.deepEqual(studentReadCount.body, { unread_count: 0 })
})

test('non-members receive 404 for conversation reads, sends, and read updates', async () => {
  const started = await request('/api/conversations', 'POST', {
    facultyId: facultyIds['geethapatil@gmail.com'],
  }, tokens.studentB)
  secondConversationId = started.body.id
  const message = await request('/api/messages', 'POST', {
    conversationId: secondConversationId,
    body: 'Private to student B and faculty Y',
  }, tokens.studentB)
  secondConversationMessageId = message.body.id

  const studentRead = await request(`/api/messages/${secondConversationId}`, 'GET', undefined, tokens.studentA)
  const studentSend = await request('/api/messages', 'POST', {
    conversationId: secondConversationId,
    body: 'Intruding message',
  }, tokens.studentA)
  const studentMarkRead = await request(`/api/conversations/${secondConversationId}/read`, 'PUT', {}, tokens.studentA)
  const studentMarkOneRead = await request(
    `/api/messages/${secondConversationMessageId}/read`,
    'PUT',
    {},
    tokens.studentA,
  )
  const otherFacultyRead = await request(
    `/api/messages/${secondConversationId}`,
    'GET',
    undefined,
    tokens.facultyX,
  )
  const adminRead = await request(
    `/api/messages/${secondConversationId}`,
    'GET',
    undefined,
    tokens.admin,
  )

  assert.equal(studentRead.response.status, 404)
  assert.equal(studentSend.response.status, 404)
  assert.equal(studentMarkRead.response.status, 404)
  assert.equal(studentMarkOneRead.response.status, 404)
  assert.equal(otherFacultyRead.response.status, 404)
  assert.equal(adminRead.response.status, 404)
})

test('message bodies must be non-empty, at most 1000 characters, and reject extra fields', async () => {
  const empty = await request('/api/messages', 'POST', {
    conversationId: mainConversationId,
    body: '   ',
  }, tokens.studentA)
  const tooLong = await request('/api/messages', 'POST', {
    conversationId: mainConversationId,
    body: 'x'.repeat(1001),
  }, tokens.studentA)
  const unknownField = await request('/api/messages', 'POST', {
    conversationId: mainConversationId,
    body: 'Hello',
    senderId: userIds['24ug1bycs1001@bmsit.in'],
  }, tokens.studentA)
  const invalidLimit = await request(
    `/api/messages/${mainConversationId}?limit=201`,
    'GET',
    undefined,
    tokens.studentA,
  )

  assert.equal(empty.response.status, 400)
  assert.equal(tooLong.response.status, 400)
  assert.equal(unknownField.response.status, 400)
  assert.equal(invalidLimit.response.status, 400)
})

test('admins receive no conversations or unread message content', async () => {
  const conversations = await request('/api/conversations', 'GET', undefined, tokens.admin)
  const unread = await request('/api/messages/unread-count', 'GET', undefined, tokens.admin)

  assert.deepEqual(conversations.body, [])
  assert.deepEqual(unread.body, { unread_count: 0 })
})

test('message sends are limited to 30 per minute per user', async () => {
  const started = await request('/api/conversations', 'POST', {
    facultyId: facultyIds['mamatha@gmail.com'],
  }, tokens.studentC)
  const responses = []

  for (let index = 0; index < 31; index += 1) {
    responses.push(await request('/api/messages', 'POST', {
      conversationId: started.body.id,
      body: `Rate test ${index + 1}`,
    }, tokens.studentC))
  }

  assert.equal(responses.slice(0, 30).every(({ response }) => response.status === 201), true)
  assert.equal(responses[30].response.status, 429)
})
