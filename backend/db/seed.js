import process from 'node:process'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import campusLocations from '../../src/data/campusLocations.js'
import db from '../src/config/db.js'

const upsertLocation = db.prepare(`
  INSERT INTO campus_locations (
    id, name, category, description, latitude, longitude, facilities, is_active
  ) VALUES (
    @id, @name, @category, @description, @latitude, @longitude, @facilities, 1
  )
  ON CONFLICT(id) DO UPDATE SET
    name = excluded.name,
    category = excluded.category,
    description = excluded.description,
    latitude = excluded.latitude,
    longitude = excluded.longitude,
    facilities = excluded.facilities,
    is_active = 1
`)

export function seedCampusLocations() {
  const seedAll = db.transaction((locations) => {
    for (const location of locations) {
      upsertLocation.run({
        id: location.id,
        name: location.name,
        category: location.category,
        description: location.description,
        latitude: location.position?.[0] ?? null,
        longitude: location.position?.[1] ?? null,
        facilities: JSON.stringify(location.facilities ?? []),
      })
    }
  })

  seedAll(campusLocations)
}

const invokedPath = process.argv[1] && resolve(process.argv[1])
if (invokedPath === fileURLToPath(import.meta.url)) {
  seedCampusLocations()
  console.log(`Seeded ${campusLocations.length} campus locations.`)
  db.close()
}
