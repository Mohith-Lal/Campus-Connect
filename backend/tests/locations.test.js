import assert from 'node:assert/strict'
import { once } from 'node:events'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import process from 'node:process'
import { after, before, test } from 'node:test'

const temporaryDirectory = mkdtempSync(join(tmpdir(), 'campus-locations-'))
process.env.DB_PATH = join(temporaryDirectory, 'locations-test.db')

const [{ default: app }, { default: db }, { seedCampusLocations }] = await Promise.all([
  import('../src/app.js'),
  import('../src/config/db.js'),
  import('../db/seed.js'),
])

let server
let baseUrl

before(async () => {
  seedCampusLocations()
  seedCampusLocations()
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

test('GET /api/locations returns the seeded locations in frontend shape', async () => {
  const response = await fetch(`${baseUrl}/api/locations`)
  const locations = await response.json()

  assert.equal(response.status, 200)
  assert.equal(locations.length, 12)
  assert.deepEqual(Object.keys(locations[0]).sort(), [
    'category',
    'description',
    'facilities',
    'id',
    'name',
    'position',
  ])
  assert.ok(Array.isArray(locations[0].facilities))
})

test('GET /api/locations/categories returns distinct active categories', async () => {
  const response = await fetch(`${baseUrl}/api/locations/categories`)

  assert.equal(response.status, 200)
  assert.deepEqual(await response.json(), [
    'Academic Blocks',
    'Facilities',
    'Food',
    'Parking',
    'Sports',
  ])
})

test('GET /api/locations/:id returns the null-position Boys\' Hostel', async () => {
  const response = await fetch(`${baseUrl}/api/locations/boys-hostel`)
  const location = await response.json()

  assert.equal(response.status, 200)
  assert.equal(location.name, "Boys' Hostel")
  assert.equal(location.position, null)
})

test('GET /api/locations/:id returns 404 for an unknown id', async () => {
  const response = await fetch(`${baseUrl}/api/locations/not-a-campus-location`)

  assert.equal(response.status, 404)
  assert.deepEqual(await response.json(), { error: 'Location not found' })
})

test('GET /api/locations supports name, category, description, and category filters', async () => {
  const searchResponse = await fetch(`${baseUrl}/api/locations?q=refreshment`)
  const searchResults = await searchResponse.json()
  const categoryResponse = await fetch(`${baseUrl}/api/locations?category=Sports`)
  const categoryResults = await categoryResponse.json()
  const combinedResponse = await fetch(
    `${baseUrl}/api/locations?q=playground&category=Sports`,
  )
  const combinedResults = await combinedResponse.json()

  assert.deepEqual(searchResults.map(({ id }) => id), ['kaapi-kuteera'])
  assert.equal(categoryResults.length, 2)
  assert.deepEqual(combinedResults.map(({ id }) => id), ['playground'])
})

test('location endpoints exclude inactive rows', async () => {
  db.prepare('UPDATE campus_locations SET is_active = 0 WHERE id = ?').run('boys-hostel')

  const listResponse = await fetch(`${baseUrl}/api/locations`)
  const locations = await listResponse.json()
  const categoriesResponse = await fetch(`${baseUrl}/api/locations/categories`)
  const categories = await categoriesResponse.json()
  const detailResponse = await fetch(`${baseUrl}/api/locations/boys-hostel`)

  assert.equal(locations.some(({ id }) => id === 'boys-hostel'), false)
  assert.equal(categories.includes('Facilities'), false)
  assert.equal(detailResponse.status, 404)
})
