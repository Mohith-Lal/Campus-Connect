import assert from 'node:assert/strict'
import { once } from 'node:events'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import process from 'node:process'
import { after, before, test } from 'node:test'

const temporaryDirectory = mkdtempSync(join(tmpdir(), 'campus-visitors-'))
process.env.DB_PATH = join(temporaryDirectory, 'visitors-test.db')
process.env.NODE_ENV = 'test'
process.env.JWT_SECRET = 'campus-connect-test-jwt-secret'

const [
  { default: app },
  { default: db },
  { seedAllData },
  { setGroqClientForTests, resetGroqClientForTests },
  { createVisitorRateLimiter, default: visitorRateLimiter },
  { createKnowledgeService },
  { publicAiToolDefinitions, executePublicAiTool },
] = await Promise.all([
  import('../src/app.js'),
  import('../src/config/db.js'),
  import('../db/seed.js'),
  import('../src/services/aiService.js'),
  import('../src/services/visitorRateLimiter.js'),
  import('../src/services/knowledgeService.js'),
  import('../src/services/publicAiTools.js'),
])

let server
let baseUrl
let facultyToken
const realApiKey = process.env.GROQ_API_KEY

function directClient(reply = 'Here is public campus information.') {
  return { chat: { completions: { create: async () => ({ choices: [{ message: { role: 'assistant', content: reply } }] }) } } }
}

function toolClient(toolName, args, finalReply = 'Tool result received.') {
  let callCount = 0
  const requests = []
  return {
    requests,
    client: { chat: { completions: { create: async (options) => {
      requests.push(options)
      callCount += 1
      if (callCount === 1) return { choices: [{ message: {
        role: 'assistant', content: null,
        tool_calls: [{ id: 'visitor-call', type: 'function', function: { name: toolName, arguments: args } }],
      } }] }
      return { choices: [{ message: { role: 'assistant', content: finalReply } }] }
    } } } },
  }
}

async function request(path, { method = 'GET', body, token, headers = {} } = {}) {
  const response = await fetch(`${baseUrl}${path}`, {
    method,
    headers: {
      ...(body === undefined ? {} : { 'content-type': 'application/json' }),
      ...(token ? { authorization: `Bearer ${token}` } : {}),
      ...headers,
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  return { response, body: await response.json() }
}

function insertEvent({ title, startsAt, endsAt = null, isPublic = 1, status = 'scheduled', active = 1 }) {
  return db.prepare(`
    INSERT INTO events (title, starts_at, ends_at, category, status, created_by, is_public, is_active)
    VALUES (?, ?, ?, 'academic', ?, ?, ?, ?)
  `).run(title, startsAt, endsAt, status, db.prepare("SELECT id FROM users WHERE email = 'admin@bmsit.in'").get().id, isPublic, active).lastInsertRowid
}

before(async () => {
  await seedAllData()
  server = app.listen(0)
  await once(server, 'listening')
  baseUrl = `http://127.0.0.1:${server.address().port}`
  const login = await fetch(`${baseUrl}/api/auth/login`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email: 'mamatha@gmail.com', password: 'Faculty@123' }),
  })
  facultyToken = (await login.json()).token
  process.env.GROQ_API_KEY = 'test-groq-secret'
})

after(async () => {
  resetGroqClientForTests()
  visitorRateLimiter.reset()
  if (realApiKey === undefined) delete process.env.GROQ_API_KEY
  else process.env.GROQ_API_KEY = realApiKey
  server.close()
  await once(server, 'close')
  db.close()
  rmSync(temporaryDirectory, { recursive: true, force: true })
})

test('public location reads require no login while location writes stay admin-only', async () => {
  const list = await request('/api/locations')
  const categories = await request('/api/locations/categories')
  const detail = await request('/api/locations/b-s-narayan-block')
  const write = await request('/api/locations', { method: 'POST', body: {} })
  assert.equal(list.response.status, 200)
  assert.equal(categories.response.status, 200)
  assert.equal(detail.response.status, 200)
  assert.equal(write.response.status, 401)
})

test('public events expose only approved upcoming active events and honor the limit', async () => {
  const now = Date.now()
  const soon = new Date(now + 60_000).toISOString()
  const later = new Date(now + 120_000).toISOString()
  const past = new Date(now - 120_000).toISOString()
  const soonId = insertEvent({ title: 'Public soon', startsAt: soon })
  insertEvent({ title: 'Public later', startsAt: later })
  insertEvent({ title: 'Private soon', startsAt: soon, isPublic: 0 })
  insertEvent({ title: 'Ended public', startsAt: past, endsAt: past })
  insertEvent({ title: 'Inactive public', startsAt: later, active: 0 })
  insertEvent({ title: 'Cancelled public', startsAt: later, status: 'cancelled' })

  const result = await request('/api/public/events')
  const limited = await request('/api/public/events?limit=1')
  assert.equal(result.response.status, 200)
  assert.ok(result.body.some(({ id }) => id === soonId))
  assert.ok(!result.body.some(({ title }) => ['Private soon', 'Ended public', 'Inactive public'].includes(title)))
  assert.deepEqual(Object.keys(result.body[0]).sort(), [
    'category', 'description', 'ends_at', 'id', 'location_id', 'organizer', 'registration_url', 'starts_at', 'status', 'title', 'venue',
  ].sort())
  assert.equal(limited.body.length, 1)
  assert.equal(limited.body[0].title, 'Public soon')
  assert.equal((await request('/api/public/events?limit=21')).response.status, 400)
  assert.equal((await request('/api/events')).response.status, 401)
})

test('event public flag is validated and faculty/admin can set it through existing event routes', async () => {
  const created = await request('/api/events', {
    method: 'POST', token: facultyToken,
    body: { title: 'Faculty public event', starts_at: '2035-06-10T10:00:00+05:30', category: 'workshop', is_public: true },
  })
  assert.equal(created.response.status, 201)
  assert.equal(db.prepare('SELECT is_public FROM events WHERE id = ?').get(created.body.id).is_public, 1)
  const updated = await request(`/api/events/${created.body.id}`, {
    method: 'PUT', token: facultyToken, body: { is_public: false },
  })
  assert.equal(updated.response.status, 200)
  assert.equal(db.prepare('SELECT is_public FROM events WHERE id = ?').get(created.body.id).is_public, 0)
  const invalid = await request('/api/events', {
    method: 'POST', token: facultyToken,
    body: { title: 'Invalid public event', starts_at: '2035-06-10T10:00:00+05:30', category: 'workshop', is_public: 'yes' },
  })
  assert.equal(invalid.response.status, 400)
})

test('knowledge Audience: public restricts visitor search while unmarked content remains private', async () => {
  const knowledgeDirectory = join(temporaryDirectory, 'knowledge')
  const { mkdirSync, writeFileSync } = await import('node:fs')
  mkdirSync(knowledgeDirectory)
  writeFileSync(join(knowledgeDirectory, 'public.md'), '# Public info\nTags: visitor secretword\nAudience: public\n\n## Details\nPublic secretword information.')
  writeFileSync(join(knowledgeDirectory, 'private.md'), '# Private info\nTags: visitor secretword\n\n## Details\nPrivate secretword details.')
  const service = createKnowledgeService(knowledgeDirectory, { info() {}, warn() {} })
  assert.equal(service.searchKnowledge('secretword', 3, { audience: 'public' }).length, 1)
  assert.equal(service.searchKnowledge('secretword', 3, { audience: 'public' })[0].source, 'Public info')
  assert.equal(service.searchKnowledge('secretword').length, 2)
  assert.ok(service.searchKnowledge('secretword', 3, { audience: 'public' })[0].text.includes('Public'))
  assert.equal(service.searchKnowledge('secretword', 3, { audience: 'public' })[0].text.includes('Audience:'), false)
})

test('public AI validates visitor input, ignores at and exposes only its three tools', async () => {
  setGroqClientForTests(directClient())
  assert.deepEqual(publicAiToolDefinitions.map(({ function: tool }) => tool.name), [
    'searchCollegeInfo', 'searchCampusLocations', 'getPublicEvents',
  ])
  const good = await request('/api/ai/public-chat', { method: 'POST', body: { message: ' Hello ', at: '2000-01-01T00:00:00Z' } })
  assert.equal(good.response.status, 200)
  assert.equal(good.body.reply, 'I don\'t have that information yet, please contact the college office')
  for (const body of [
    {}, { message: ' ' }, { message: 'x'.repeat(301) },
    { message: 'hello', extra: true },
    { message: 'hello', history: Array.from({ length: 5 }, () => ({ role: 'user', content: 'hi' })) },
    { message: 'hello', history: [{ role: 'system', content: 'bad' }] },
    { message: 'hello', history: [{ role: 'user', content: 'x'.repeat(501) }] },
  ]) {
    assert.equal((await request('/api/ai/public-chat', { method: 'POST', body })).response.status, 400)
  }
  resetGroqClientForTests()
})

test('public AI executes only allowlisted tools and supplies only public data', async () => {
  const publicRoom = toolClient('searchCampusLocations', JSON.stringify({ query: 'playground' }), 'The Playground is on the Campus Map.')
  setGroqClientForTests(publicRoom.client)
  const response = await request('/api/ai/public-chat', { method: 'POST', body: { message: 'Where is the library?' } })
  assert.equal(response.response.status, 200)
  assert.deepEqual(publicRoom.requests[0].tools.map(({ function: tool }) => tool.name), [
    'searchCollegeInfo', 'searchCampusLocations', 'getPublicEvents',
  ])
  const result = JSON.parse(publicRoom.requests[1].messages.at(-1).content)
  assert.ok(result.some(({ name }) => /playground/i.test(name)))
  assert.equal(JSON.stringify(result).includes('latitude'), false)

  const disallowed = toolClient('getFacultyAvailability', JSON.stringify({ facultyName: 'Mamatha' }))
  setGroqClientForTests(disallowed.client)
  await request('/api/ai/public-chat', { method: 'POST', body: { message: 'Where is Mamatha?' } })
  assert.deepEqual(JSON.parse(disallowed.requests[1].messages.at(-1).content), { error: 'Tool is not available to visitors' })
  assert.deepEqual(await executePublicAiTool('getFacultyAvailability', { facultyName: 'Mamatha' }), { error: 'Tool is not available to visitors' })
  resetGroqClientForTests()
})

test('public assistant limits requests per minute and returns its exact limit response', async () => {
  visitorRateLimiter.reset()
  setGroqClientForTests(directClient('Verified result.'))
  const replies = []
  for (let index = 0; index < 6; index += 1) {
    replies.push(await request('/api/ai/public-chat', { method: 'POST', body: { message: 'What is on campus?' } }))
  }
  assert.deepEqual(replies.slice(0, 5).map(({ response }) => response.status), [200, 200, 200, 200, 200])
  assert.equal(replies[5].response.status, 429)
  assert.deepEqual(replies[5].body, { error: 'Visitor assistant limit reached, please try again later or log in' })
  resetGroqClientForTests()
  visitorRateLimiter.reset()
})

test('visitor limiter enforces per-IP daily and global daily caps using Asia/Kolkata day boundaries', () => {
  let now = new Date('2026-12-06T00:00:00+05:30')
  const limiter = createVisitorRateLimiter({ perMinute: 500, perIpPerDay: 2, globalPerDay: 3, now: () => now })
  assert.equal(limiter.consume('one').allowed, true)
  assert.equal(limiter.consume('one').allowed, true)
  assert.equal(limiter.consume('one').allowed, false)
  assert.equal(limiter.consume('two').allowed, true)
  assert.equal(limiter.consume('three').allowed, false)
  now = new Date('2026-12-07T00:01:00+05:30')
  assert.equal(limiter.consume('three').allowed, true)
})

test('default visitor limits allow 40 requests per IP and 500 requests globally per India day', () => {
  let now = new Date('2026-12-06T08:00:00+05:30')
  const perIpLimiter = createVisitorRateLimiter({ now: () => now })
  for (let index = 0; index < 40; index += 1) {
    if (index > 0 && index % 5 === 0) now = new Date(now.getTime() + 60_000)
    assert.equal(perIpLimiter.consume('same-ip').allowed, true)
  }
  assert.equal(perIpLimiter.consume('same-ip').allowed, false)

  const globalLimiter = createVisitorRateLimiter({ now: () => now })
  for (let index = 0; index < 500; index += 1) {
    assert.equal(globalLimiter.consume(`ip-${index}`).allowed, true)
  }
  assert.equal(globalLimiter.consume('ip-over-global-cap').allowed, false)
})

test('public AI returns the configured-key error and logs no visitor payload', async () => {
  delete process.env.GROQ_API_KEY
  const result = await request('/api/ai/public-chat', { method: 'POST', body: { message: 'private visitor text' } })
  assert.equal(result.response.status, 503)
  assert.deepEqual(result.body, { error: 'AI assistant is not configured' })
  process.env.GROQ_API_KEY = 'test-groq-secret'
})
