import assert from 'node:assert/strict'
import { once } from 'node:events'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import process from 'node:process'
import { after, before, test } from 'node:test'
import jwt from 'jsonwebtoken'

const temporaryDirectory = mkdtempSync(join(tmpdir(), 'campus-security-'))
process.env.DB_PATH = join(temporaryDirectory, 'security-test.db')
process.env.NODE_ENV = 'test'
process.env.JWT_SECRET = 'campus-connect-security-test-secret'
process.env.CLIENT_ORIGIN = 'http://localhost:5173, http://127.0.0.1:5173'

const [{ default: app }, { default: db }, { seedAllData }, { apiErrorHandler }, { countUsersWithSeededPasswords }] = await Promise.all([
  import('../src/app.js'),
  import('../src/config/db.js'),
  import('../db/seed.js'),
  import('../src/middleware/apiErrorHandler.js'),
  import('../src/services/defaultPasswordSafety.js'),
])

let server
let baseUrl

function normalizePath(path) {
  const normalized = path.replace(/\/$/, '')
  return normalized || '/'
}

function listRoutes(stack, prefix = '') {
  const routes = []
  let hasRouterAuth = false

  for (const layer of stack) {
    if (layer.route) {
      const requiresAuth = hasRouterAuth || layer.route.stack.some(
        (routeLayer) => routeLayer.handle?.name === 'requireAuth',
      )
      const routePath = `${prefix}${layer.route.path}`
      for (const method of Object.keys(layer.route.methods)) {
        routes.push({
          method: method.toUpperCase(),
          path: normalizePath(routePath),
          requiresAuth,
        })
      }
      continue
    }

    if (layer.name === 'requireAuth') {
      hasRouterAuth = true
      continue
    }

    if (layer.handle?.stack) {
      routes.push(...listRoutes(layer.handle.stack, `${prefix}${layer.rawPath || ''}`))
    }
  }

  return routes
}

async function jsonFetch(path, options = {}) {
  const response = await fetch(`${baseUrl}${path}`, options)
  let body
  try {
    body = await response.json()
  } catch {
    body = null
  }
  return { response, body }
}

before(async () => {
  await seedAllData()
  server = app.listen(0)
  await once(server, 'listening')
  baseUrl = `http://127.0.0.1:${server.address().port}`
})

after(async () => {
  server.close()
  await once(server, 'close')
  db.close()
  rmSync(temporaryDirectory, { recursive: true, force: true })
})

test('every unauthenticated API route is in the explicit public allowlist', () => {
  const allowlist = [
    'GET /api/health',
    'GET /api/locations',
    'GET /api/locations/categories',
    'GET /api/locations/:id',
    'GET /api/public/events',
    'POST /api/ai/public-chat',
    'POST /api/auth/login',
  ].sort()
  const unauthenticated = listRoutes(app.router.stack)
    .filter(({ requiresAuth }) => !requiresAuth)
    .map(({ method, path }) => `${method} ${path}`)
    .sort()

  assert.deepEqual(unauthenticated, allowlist)
})

test('CORS allows configured comma-separated origins and Helmet security headers are present', async () => {
  const allowed = await jsonFetch('/api/health', { headers: { origin: 'http://127.0.0.1:5173' } })
  const denied = await jsonFetch('/api/health', { headers: { origin: 'https://unapproved.example' } })

  assert.equal(allowed.response.headers.get('access-control-allow-origin'), 'http://127.0.0.1:5173')
  assert.equal(denied.response.headers.get('access-control-allow-origin'), null)
  assert.ok(allowed.response.headers.get('x-content-type-options'))
})

test('request logs include method, path, status, duration and omit query strings and visitor IP', async () => {
  const originalInfo = console.info
  const logs = []
  console.info = (...values) => logs.push(values.join(' '))
  try {
    await jsonFetch('/api/health?secret=query-must-not-be-logged')
  } finally {
    console.info = originalInfo
  }

  assert.equal(logs.length, 1)
  assert.match(logs[0], /^GET \/api\/health 200 \d+\.\d+ms$/)
  assert.equal(logs[0].includes('secret'), false)
  assert.equal(logs[0].includes('127.0.0.1'), false)
})

test('JSON request bodies are capped at 100kb', async () => {
  const result = await jsonFetch('/api/auth/login', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email: 'a@b.c', password: 'x'.repeat(110_000) }),
  })

  assert.equal(result.response.status, 413)
  assert.deepEqual(result.body, { error: 'request entity too large' })
})

test('unknown errors return a generic response and only safe error metadata is logged', () => {
  const originalError = console.error
  const logs = []
  let status
  let body
  console.error = (...values) => logs.push(JSON.stringify(values))
  try {
    apiErrorHandler(
      Object.assign(new Error('SQL secret-key private message'), { code: 'SQLITE_FAILURE', stack: 'private stack trace' }),
      {},
      {
        status(value) { status = value; return this },
        json(value) { body = value; return this },
      },
      () => {},
    )
  } finally {
    console.error = originalError
  }

  assert.equal(status, 500)
  assert.deepEqual(body, { error: 'Something went wrong' })
  assert.equal(JSON.stringify(logs).includes('SQL secret-key private message'), false)
  assert.equal(JSON.stringify(logs).includes('private stack trace'), false)
})

test('inactive accounts are rejected and database role changes apply to valid existing tokens', async () => {
  const user = db.prepare("SELECT id, role FROM users WHERE email = ?").get('24ug1bycs1001@bmsit.in')
  const token = jwt.sign({ sub: String(user.id), role: 'student' }, process.env.JWT_SECRET, { expiresIn: '1h' })
  const auth = { authorization: `Bearer ${token}` }
  const updateUser = db.prepare('UPDATE users SET is_active = ?, role = ? WHERE id = ?')

  try {
    updateUser.run(0, user.role, user.id)
    const inactive = await jsonFetch('/api/auth/me', { headers: auth })
    assert.equal(inactive.response.status, 403)

    updateUser.run(1, 'admin', user.id)
    const promoted = await jsonFetch('/api/locations', {
      method: 'POST',
      headers: { ...auth, 'content-type': 'application/json' },
      body: JSON.stringify({
        id: 'security-role-refresh-check',
        name: 'Security role refresh check',
        category: 'Facilities',
        description: null,
        position: null,
        facilities: [],
      }),
    })
    assert.equal(promoted.response.status, 201)
    db.prepare('DELETE FROM campus_locations WHERE id = ?').run('security-role-refresh-check')
  } finally {
    updateUser.run(1, user.role, user.id)
    db.prepare('DELETE FROM campus_locations WHERE id = ?').run('security-role-refresh-check')
  }
})

test('seeded default passwords are counted for the production startup warning', async () => {
  assert.equal(await countUsersWithSeededPasswords(db), 74)
  const warnings = []
  const { warnIfSeededDefaultPasswordsRemain } = await import('../src/services/defaultPasswordSafety.js')
  assert.equal(await warnIfSeededDefaultPasswordsRemain(db, { warn: (message) => warnings.push(message) }), 74)
  assert.match(warnings[0], /74 account\(s\) still use a seeded default password/)
  assert.equal(warnings[0].includes('@'), false)
})
