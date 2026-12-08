import assert from 'node:assert/strict'
import { once } from 'node:events'
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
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
  { createKnowledgeService, searchKnowledge, loadedKnowledgeChunks },
  { getAcademicCalendar, academicCalendarEvents },
  { seedAcademicCalendarHolidays, academicCalendarHolidays },
  { getFacultyAvailability },
] = await Promise.all([
  import('../src/app.js'),
  import('../src/config/db.js'),
  import('../db/seed.js'),
  import('../src/services/aiService.js'),
  import('../src/services/aiTools.js'),
  import('../src/controllers/aiController.js'),
  import('../src/services/knowledgeService.js'),
  import('../src/services/calendarService.js'),
  import('../db/academicCalendarSeed.js'),
  import('../src/services/availabilityService.js'),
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
  assert.equal(dev.response.status, 200)
  const devResult = JSON.parse(devMock.requests[1].messages.at(-1).content)
  assert.equal(devResult.status, 'in_class')
  assert.equal(devResult.status, expected.status)

  process.env.NODE_ENV = 'production'
  try {
    const prodMock = toolClient('getFacultyAvailability', JSON.stringify({ facultyName: 'Mamatha' }))
    setGroqClientForTests(prodMock.client)
    const prod = await request({ message: 'Check Mamatha', at })
    assert.equal(prod.response.status, 200)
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

test('knowledge loader splits heading chunks, skips README, handles headingless files, and warns on missing folders', () => {
  const directory = join(temporaryDirectory, 'loader-fixture')
  mkdirSync(directory)
  writeFileSync(join(directory, 'README.md'), '# Ignored\nTags: ignored\n## Ignored\nNo result.')
  writeFileSync(join(directory, 'policies.md'), '# Policies\nTags: attendance, college\n\n## Attendance\nMaintain 85%.\n\n## Leave\nApply in advance.')
  writeFileSync(join(directory, 'misc.md'), '# Miscellaneous\nTags: campus\nA file without headings.')
  const logs = { info: [], warnings: [] }
  const loader = createKnowledgeService(directory, {
    info: (message) => logs.info.push(message),
    warn: (message) => logs.warnings.push(message),
  })
  const missing = createKnowledgeService(join(directory, 'missing'), {
    info() {},
    warn: (message) => logs.warnings.push(message),
  })

  assert.equal(loader.chunks.length, 3)
  const attendanceChunk = loader.chunks.find(({ heading }) => heading === 'Attendance')
  assert.equal(attendanceChunk.source, 'Policies')
  assert.equal(attendanceChunk.text, 'Maintain 85%.')
  assert.ok(loader.chunks.some(({ source, heading }) => source === 'Miscellaneous' && heading === ''))
  assert.equal(missing.chunks.length, 0)
  assert.equal(logs.info.length, 1)
  assert.equal(logs.warnings.length, 1)
})

test('verified knowledge searches return the intended topic chunks without exposing file paths', () => {
  assert.equal(loadedKnowledgeChunks, 32)
  const queries = [
    ['attendance rule', '85%'],
    ['library timings', '8:45'],
    ['hostel fees', '1,61,200'],
    ['mess timings', '7:45 AM'],
    ['who teaches TOC', 'Prof. Mamatha M.'],
  ]
  for (const [query, expectedText] of queries) {
    const results = searchKnowledge(query)
    assert.ok(results.some((result) => result.text.includes(expectedText)), query)
    assert.equal(JSON.stringify(results).includes('backend/knowledge'), false)
    assert.equal(JSON.stringify(results).includes('.md'), false)
  }
  assert.deepEqual(searchKnowledge('unrelated quantum spaceship topic'), [])

  const directory = new URL('../knowledge/', import.meta.url)
  const markdownFiles = readdirSync(directory).filter((file) => file.endsWith('.md'))
  for (const file of markdownFiles) {
    const contents = readFileSync(new URL(file, directory), 'utf8')
    assert.doesNotMatch(contents, /IFSC|\bSB A\/c\b/i, file)
  }
})

test('placement knowledge preserves the exact batch summary figures', () => {
  const summary = searchKnowledge('highest package 2026')
    .find(({ source, heading }) => source === 'Placements' && heading === 'Placement summary by batch')
  assert.ok(summary)
  assert.match(summary.text, /2026 batch: 894 job offers, 659 students placed, highest salary 46\.8 LPA, 70\.51% of graduates placed, 200\+ companies participated\./)
  assert.match(summary.text, /2025 batch: 1044 job offers, 847 students placed, highest salary 33 LPA, 80\.7% of graduates placed, 200\+ companies participated\./)
  assert.match(summary.text, /2024 batch: 1049 job offers, 792 students placed, highest salary 26\.4 LPA, 82\.24% of graduates placed, 200\+ companies participated\./)
  assert.match(summary.text, /2023 batch: 1144 job offers, 793 students placed, highest salary 25\.64 LPA, 83\.83% of graduates placed, 200\+ companies participated\./)
  assert.ok(searchKnowledge('highest package 2026').some(({ text }) => text.includes('46.8 LPA')))
})

test('placement branch percentages are stored once with four year values and preserve published dashes', () => {
  const placementsFile = readFileSync(new URL('../knowledge/placements.md', import.meta.url), 'utf8')
    .replace(/\r\n/g, '\n')
  const engineering = placementsFile.split('## Branch-wise placement percentage: engineering branches\n')[1].split('\n## ')[0]
  const postgraduate = placementsFile.split('## Branch-wise placement percentage: postgraduate programmes\n')[1].split('\n## ')[0]
  const branchRows = [...engineering.split(/\r?\n/), ...postgraduate.split(/\r?\n/)].filter((line) => line.startsWith('- '))
  const branchNames = branchRows.map((line) => line.slice(2, line.indexOf(':')))
  const knowledge = createKnowledgeService(undefined, { info() {}, warn() {} })
  const placementChunks = knowledge.chunks.filter(({ source }) => source === 'Placements')
  const engineeringResult = searchKnowledge('CSE placement percentage')
    .find(({ heading }) => heading === 'Branch-wise placement percentage: engineering branches')
  const postgraduateResult = searchKnowledge('MBA placements')
    .find(({ heading }) => heading === 'Branch-wise placement percentage: postgraduate programmes')

  assert.equal(branchRows.length, 11)
  assert.equal(new Set(branchNames).size, 11)
  assert.ok(branchRows.every((line) => (line.match(/\((?:2023|2024|2025|2026)\)/g) || []).length === 4))
  assert.ok(branchRows.find((line) => line.startsWith('- Master of Business Administration:'))?.includes('- (2023)'))
  assert.equal(branchRows.some((line) => /: 0(?:\.0+)? \(2023\)/.test(line)), false)
  assert.equal(searchKnowledge('CSE placement percentage').some(({ text }) => text.includes('78.30')), true)
  assert.ok(engineeringResult?.text.includes('78.30'))
  assert.ok(postgraduateResult?.text.includes('- (2023)'))
  assert.equal(postgraduateResult.text.includes('0 (2023)'), false)
  assert.ok(placementChunks.length > 0)
  assert.ok(placementChunks.every(({ text }) => text.length <= 1200))
  assert.equal(JSON.stringify(searchKnowledge('company recruiters placements', 10)).includes('backend/knowledge'), false)
})

test('mocked assistant round trip searches placements knowledge and grounds its answer in that result', async () => {
  resetAiRateLimitForTests()
  const mock = toolClient(
    'searchCollegeInfo',
    JSON.stringify({ query: 'highest package 2026' }),
    'According to the Placements info, the highest salary for the 2026 batch was 46.8 LPA.',
  )
  setGroqClientForTests(mock.client)
  const result = await request({ message: 'What was the highest package in 2026?' })
  const knowledgeResult = JSON.parse(mock.requests[1].messages.at(-1).content)

  assert.equal(result.response.status, 200)
  assert.match(result.body.reply, /46\.8 LPA/)
  assert.deepEqual(result.body.toolsUsed, ['searchCollegeInfo'])
  assert.ok(knowledgeResult.results.some(({ text }) => text.includes('46.8 LPA')))
  assert.match(mock.requests[0].messages[0].content, /placements, packages, salaries, offers, recruiters, or branch-wise results, call searchCollegeInfo first/)
  assert.match(mock.requests[0].messages[0].content, /A dash means no figure was published/)
  resetGroqClientForTests()
})

test('college info tool validates arguments and returns a no-match note without file paths', async () => {
  const result = await executeAiTool('searchCollegeInfo', { query: 'attendance rule' })
  const noMatch = await executeAiTool('searchCollegeInfo', { query: 'unrelated spaceship' })
  const invalid = await executeAiTool('searchCollegeInfo', { query: 'x', extra: true })

  assert.ok(result.results.some((entry) => entry.text.includes('85%')))
  assert.deepEqual(noMatch, { results: [], note: 'No matching information found' })
  assert.deepEqual(invalid, { error: 'Invalid arguments for tool' })
  assert.equal(JSON.stringify(result).includes('.md'), false)
})

test('academic calendar has 35 valid dates and computes injected statuses and day offsets', () => {
  assert.equal(academicCalendarEvents.length, 35)
  for (const event of academicCalendarEvents) {
    assert.equal(new Date(`${event.start}T00:00:00Z`).toISOString().slice(0, 10), event.start)
    assert.equal(new Date(`${event.end}T00:00:00Z`).toISOString().slice(0, 10), event.end)
    assert.ok(event.end >= event.start)
  }

  const dec06 = new Date('2026-12-06T10:00:00+05:30')
  const upcoming = getAcademicCalendar({ upcomingOnly: true, now: dec06 })
  assert.equal(upcoming.events[0].title, 'Mini project Review II')
  assert.equal(upcoming.events[0].daysUntilStart, 1)
  assert.deepEqual(
    (({ start, end }) => [start, end])(upcoming.events[0]),
    ['2026-12-07', '2026-12-08'],
  )

  const ia2 = getAcademicCalendar({ query: 'IA2', limit: 20, now: dec06 }).events
    .find(({ title }) => title === 'Internal Assessment 2 (IA2)')
  assert.equal(ia2.start, '2026-12-16')
  assert.equal(ia2.end, '2026-12-18')
  assert.equal(ia2.daysUntilStart, 10)
  assert.equal(ia2.status, 'upcoming')

  const inProgress = getAcademicCalendar({ query: 'IA2', limit: 20, now: new Date('2026-12-17T10:00:00+05:30') })
    .events.find(({ title }) => title === 'Internal Assessment 2 (IA2)')
  assert.equal(inProgress.status, 'ongoing')
  assert.equal(inProgress.daysUntilStart, -1)

  const ia1 = getAcademicCalendar({ query: 'IA1', now: dec06 }).events
    .find(({ title }) => title === 'Internal Assessment 1 (IA1)')
  assert.equal(ia1.status, 'past')
  assert.ok(ia1.daysUntilStart < 0)

  const holidays = getAcademicCalendar({ query: 'holiday', limit: 20, now: dec06 })
  assert.equal(holidays.events.length, 9)
  assert.ok(holidays.events.every(({ category }) => category === 'holiday'))
  const empty = getAcademicCalendar({ query: 'nothing matches this', now: dec06 })
  assert.equal(empty.events.length, 0)
  assert.match(empty.note, /Semester End Examination dates are not included/)
})

test('calendar tool enforces strict filters and always returns its note', async () => {
  const result = await executeAiTool('getAcademicCalendar', {
    query: 'IA2', from: '2026-12-01', to: '2026-12-31', upcomingOnly: true, limit: 20,
  }, { now: new Date('2026-12-06T10:00:00+05:30') })
  const invalid = await executeAiTool('getAcademicCalendar', { from: '2026-02-30', extra: true })
  assert.match(result.note, /Semester End Examination dates are not included/)
  assert.ok(result.events.some(({ title }) => title === 'Internal Assessment 2 (IA2)'))
  assert.deepEqual(invalid, { error: 'Invalid arguments for tool' })
})

test('academic calendar holidays seed idempotently without overwriting user holidays', () => {
  const userHolidayDate = '2099-01-02'
  db.prepare('INSERT INTO calendar_holidays (local_date, name) VALUES (?, ?)').run(userHolidayDate, 'User holiday')
  seedAcademicCalendarHolidays()
  seedAcademicCalendarHolidays()
  const seededDates = academicCalendarHolidays.map(({ local_date }) => local_date)
  const holidayRows = db.prepare(`
    SELECT local_date, name FROM calendar_holidays WHERE local_date IN (${seededDates.map(() => '?').join(',')})
  `).all(...seededDates)

  assert.equal(holidayRows.length, 9)
  assert.equal(db.prepare('SELECT name FROM calendar_holidays WHERE local_date = ?').get(userHolidayDate).name, 'User holiday')
  assert.equal(
    getFacultyAvailability(1, new Date('2026-09-14T10:00:00+05:30')).status,
    'holiday',
  )
  db.prepare('DELETE FROM calendar_holidays WHERE local_date = ?').run(userHolidayDate)
})

test('mocked assistant round trip returns knowledge and calendar results to the model', async () => {
  resetAiRateLimitForTests()
  const toolCalls = [
    { id: 'knowledge-call', type: 'function', function: { name: 'searchCollegeInfo', arguments: '{"query":"attendance rule"}' } },
    { id: 'calendar-call', type: 'function', function: { name: 'getAcademicCalendar', arguments: '{"query":"IA2","limit":20}' } },
  ]
  const requests = []
  let completionCount = 0
  setGroqClientForTests({ chat: { completions: { create: async (options) => {
    requests.push(options)
    completionCount += 1
    return completionCount === 1
      ? { choices: [{ message: { role: 'assistant', tool_calls: toolCalls } }] }
      : { choices: [{ message: { role: 'assistant', content: 'According to the attendance information, the requirement is 85%. IA2 is scheduled for 16 to 18 December.' } }] }
  } } } })
  const result = await request({ message: 'What is the attendance rule and when is IA2?', at: '2026-12-06T10:00:00+05:30' })
  assert.equal(result.response.status, 200)
  const toolMessages = requests[1].messages.filter(({ role }) => role === 'tool')
  const knowledgeResult = JSON.parse(toolMessages[0].content)
  const calendarResult = JSON.parse(toolMessages[1].content)

  assert.match(result.body.reply, /85%.*16 to 18 December/)
  assert.deepEqual(result.body.toolsUsed, ['searchCollegeInfo', 'getAcademicCalendar'])
  assert.ok(knowledgeResult.results[0].text.includes('85%'))
  assert.ok(calendarResult.events.some(({ start, end }) => start === '2026-12-16' && end === '2026-12-18'))
  assert.match(requests[0].messages[0].content, /call searchCollegeInfo first/)
  assert.match(requests[0].messages[0].content, /call getAcademicCalendar/)
  resetGroqClientForTests()
})
