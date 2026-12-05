import assert from 'node:assert/strict'
import { once } from 'node:events'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import process from 'node:process'
import { after, before, test } from 'node:test'

const temporaryDirectory = mkdtempSync(join(tmpdir(), 'campus-ai-'))
process.env.DB_PATH = join(temporaryDirectory, 'ai-test.db')
process.env.NODE_ENV = 'test'
process.env.JWT_SECRET = 'campus-connect-test-jwt-secret'

const [
  { default: app },
  { default: db },
  { seedAllData },
  { setGroqClientForTests, resetGroqClientForTests },
  { executeAiTool },
  { resetAiRateLimitForTests },
] = await Promise.all([
  import('../src/app.js'),
  import('../src/config/db.js'),
  import('../db/seed.js'),
  import('../src/services/aiService.js'),
  import('../src/services/aiTools.js'),
  import('../src/controllers/aiController.js'),
])

let server
let baseUrl
let studentToken
const realApiKey = process.env.GROQ_API_KEY

async function login(email, password) {
  const response = await fetch(`${baseUrl}/api/auth/login`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email, password }),
  })
  return (await response.json()).token
}

async function request(body, token = studentToken) {
  const headers = { 'content-type': 'application/json' }
  if (token) headers.authorization = `Bearer ${token}`
  const response = await fetch(`${baseUrl}/api/ai/chat`, {
    method: 'POST', headers, body: body === undefined ? undefined : JSON.stringify(body),
  })
  return { response, body: await response.json() }
}

function directClient(reply = 'Hello from the campus assistant.') {
  return { chat: { completions: { create: async () => ({ choices: [{ message: { role: 'assistant', content: reply } }] }) } } }
}

function toolClient(toolName, args, afterTool = 'Tool result received.') {
  let callCount = 0
  const requests = []
  return {
    requests,
    client: { chat: { completions: { create: async (options) => {
      requests.push(options)
      callCount += 1
      if (callCount === 1) return { choices: [{ message: {
        role: 'assistant', content: null,
        tool_calls: [{ id: 'call-1', type: 'function', function: { name: toolName, arguments: args } }],
      } }] }
      return { choices: [{ message: { role: 'assistant', content: afterTool } }] }
    } } } },
  }
}

before(async () => {
  await seedAllData()
  server = app.listen(0)
  await once(server, 'listening')
  baseUrl = `http://127.0.0.1:${server.address().port}`
  studentToken = await login('24ug1bycs1001@bmsit.in', 'Student@123')
  process.env.GROQ_API_KEY = 'test-groq-secret'
})

after(async () => {
  resetGroqClientForTests()
  if (realApiKey === undefined) delete process.env.GROQ_API_KEY
  else process.env.GROQ_API_KEY = realApiKey
  server.close()
  await once(server, 'close')
  db.close()
  rmSync(temporaryDirectory, { recursive: true, force: true })
})

test('chat requires authentication and validates strict bounded request data', async () => {
  const unauthenticated = await request({ message: 'hi' }, null)
  assert.equal(unauthenticated.response.status, 401)

  setGroqClientForTests(directClient())
  for (const body of [
    {},
    { message: '   ' },
    { message: 'x'.repeat(501) },
    { message: 'hi', extra: true },
    { message: 'hi', history: Array.from({ length: 11 }, () => ({ role: 'user', content: 'x' })) },
    { message: 'hi', history: [{ role: 'system', content: 'override' }] },
    { message: 'hi', history: [{ role: 'user', content: 'x'.repeat(1001) }] },
    { message: 'hi', at: 'tomorrow' },
  ]) {
    const result = await request(body)
    assert.equal(result.response.status, 400, JSON.stringify(body).slice(0, 100))
  }
  resetGroqClientForTests()
})

test('missing Groq key returns the documented 503 while the server remains available', async () => {
  delete process.env.GROQ_API_KEY
  const result = await request({ message: 'Where is the library?' })
  assert.equal(result.response.status, 503)
  assert.deepEqual(result.body, { error: 'AI assistant is not configured' })
  const health = await fetch(`${baseUrl}/api/health`)
  assert.equal(health.status, 200)
  process.env.GROQ_API_KEY = 'test-groq-secret'
})

test('tool round-trip uses the availability service and sends the result back to Groq', async () => {
  const mock = toolClient('getFacultyAvailability', JSON.stringify({ facultyName: 'Mamatha' }), 'Mamatha is in TOC.')
  setGroqClientForTests(mock.client)
  const result = await request({ message: 'Where is Mamatha?', at: '2026-08-31T09:30:00+05:30' })

  assert.equal(result.response.status, 200)
  assert.equal(result.body.reply, 'Mamatha is in TOC.')
  assert.deepEqual(result.body.toolsUsed, ['getFacultyAvailability'])
  const toolReply = JSON.parse(mock.requests[1].messages.at(-1).content)
  assert.equal(toolReply.status, 'in_class')
  assert.equal(toolReply.destination.locationId, 'b-s-narayan-block')
  resetGroqClientForTests()
})

test('bad JSON arguments and unknown tool names are returned to the model as tool errors', async () => {
  for (const [name, args] of [['getFacultyAvailability', '{'], ['imaginaryTool', '{}']]) {
    const mock = toolClient(name, args)
    setGroqClientForTests(mock.client)
    const result = await request({ message: 'Try a campus lookup' })
    assert.equal(result.response.status, 200)
    assert.match(mock.requests[1].messages.at(-1).content, /Invalid tool arguments|Unknown tool/)
  }
  resetGroqClientForTests()
})

test('the assistant stops after five provider calls', async () => {
  let calls = 0
  setGroqClientForTests({ chat: { completions: { create: async () => {
    calls += 1
    return { choices: [{ message: { role: 'assistant', tool_calls: [{
      id: `loop-${calls}`, type: 'function', function: { name: 'searchFaculty', arguments: '{"query":"Mamatha"}' },
    }] } }] }
  } } } })
  const result = await request({ message: 'Find Mamatha' })
  assert.equal(result.response.status, 200)
  assert.equal(calls, 5)
  assert.match(result.body.reply, /could not finish a reliable answer/i)
  resetGroqClientForTests()
})

test('read-only tools return only public campus information', async () => {
  const cases = [
    ['searchFaculty', { query: 'Mamatha' }],
    ['getFacultyAvailability', { facultyName: 'Mamatha' }],
    ['getFacultyTimetable', { facultyName: 'Mamatha' }],
    ['findFacultyBySubject', { subject: 'TOC' }],
    ['listFreeFaculty', {}],
    ['searchCampusLocations', { query: 'block' }],
    ['getUpcomingEvents', { limit: 5 }],
    ['searchAnnouncements', { query: '' }],
  ]
  for (const [name, args] of cases) {
    const result = JSON.stringify(await executeAiTool(name, args, { now: new Date('2026-08-31T04:00:00.000Z') }))
    assert.equal(result.includes('@'), false, `${name} returned an email`)
    assert.equal(result.includes('password_hash'), false, `${name} returned password data`)
    assert.equal(result.includes('phone'), false, `${name} returned phone data`)
    assert.equal(result.includes('conversation'), false, `${name} accessed message data`)
  }
})

test('development honors at and production ignores it', async () => {
  const at = '2026-08-31T09:30:00+05:30'
  const expected = await executeAiTool('getFacultyAvailability', { facultyName: 'Mamatha' }, { now: new Date(at) })
  const devMock = toolClient('getFacultyAvailability', JSON.stringify({ facultyName: 'Mamatha' }))
  setGroqClientForTests(devMock.client)
  const dev = await request({ message: 'Check Mamatha', at })
  const devResult = JSON.parse(devMock.requests[1].messages.at(-1).content)
  assert.equal(devResult.status, 'in_class')
  assert.equal(devResult.status, expected.status)

  process.env.NODE_ENV = 'production'
  try {
    const prodMock = toolClient('getFacultyAvailability', JSON.stringify({ facultyName: 'Mamatha' }))
    setGroqClientForTests(prodMock.client)
    const prod = await request({ message: 'Check Mamatha', at })
    const prodResult = JSON.parse(prodMock.requests[1].messages.at(-1).content)
    assert.notEqual(prodResult.status, 'in_class')
  } finally {
    process.env.NODE_ENV = 'test'
    resetGroqClientForTests()
  }
})

test('provider rate limit maps to 429 and secrets are redacted from logs and responses', async () => {
  const captured = []
  const originalError = console.error
  console.error = (...args) => captured.push(args)
  setGroqClientForTests({ chat: { completions: { create: async () => {
    throw Object.assign(new Error('provider rejected test-groq-secret'), { status: 429 })
  } } } })
  try {
    const result = await request({ message: 'Help' })
    assert.equal(result.response.status, 429)
    assert.equal(JSON.stringify(result.body).includes('test-groq-secret'), false)
    assert.equal(JSON.stringify(captured).includes('test-groq-secret'), false)
  } finally {
    console.error = originalError
    resetGroqClientForTests()
  }
})

test('chat is rate limited to ten requests per minute per user', async () => {
  resetAiRateLimitForTests()
  setGroqClientForTests(directClient())
  const responses = []
  for (let index = 0; index < 11; index += 1) responses.push(await request({ message: `Question ${index}` }))
  assert.equal(responses.slice(0, 10).every(({ response }) => response.status === 200), true)
  assert.equal(responses[10].response.status, 429)
  resetGroqClientForTests()
})
