import bcrypt from 'bcryptjs'
import process from 'node:process'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import campusLocations from '../../src/data/campusLocations.js'
import db from '../src/config/db.js'

// Faculty accounts: add or update demo faculty accounts here.
export const facultyAccounts = [
  { name: 'Chandrashekhar', email: 'chandrashekhar@gmail.com' },
  { name: 'Mamatha', email: 'mamatha@gmail.com' },
  { name: 'Geetha Patil', email: 'geethapatil@gmail.com' },
  { name: 'Naga Sushma', email: 'nagasushma@gmail.com' },
  { name: 'Saritha', email: 'saritha@gmail.com' },
  { name: 'Arnab', email: 'arnab@gmail.com' },
]

const defaultPasswords = {
  student: 'Student@123',
  faculty: 'Faculty@123',
  admin: 'Admin@123',
}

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

const upsertUser = db.prepare(`
  INSERT INTO users (email, name, password_hash, role, roll_no)
  VALUES (@email, @name, @password_hash, @role, @roll_no)
  ON CONFLICT(email) DO UPDATE SET
    name = excluded.name,
    role = excluded.role,
    roll_no = excluded.roll_no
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

function getDemoUsers() {
  const students = Array.from({ length: 67 }, (_, index) => {
    const number = index + 1001
    const email = `24ug1bycs${number}@bmsit.in`
    return {
      email,
      name: `Student ${number}`,
      role: 'student',
      roll_no: email.split('@')[0].toUpperCase(),
    }
  })
  const faculty = facultyAccounts.map(({ name, email }) => ({
    email: email.toLowerCase(),
    name,
    role: 'faculty',
    roll_no: null,
  }))
  const admin = [{
    email: 'admin@bmsit.in',
    name: 'Admin',
    role: 'admin',
    roll_no: null,
  }]

  return [...students, ...faculty, ...admin]
}

export async function seedDemoUsers() {
  const passwordHashes = Object.fromEntries(
    await Promise.all(
      Object.entries(defaultPasswords).map(async ([role, password]) => [
        role,
        await bcrypt.hash(password, 10),
      ]),
    ),
  )
  const seedAll = db.transaction((users) => {
    for (const user of users) {
      upsertUser.run({
        ...user,
        email: user.email.toLowerCase(),
        password_hash: passwordHashes[user.role],
      })
    }
  })

  seedAll(getDemoUsers())
}

export async function seedAllData() {
  seedCampusLocations()
  await seedDemoUsers()
}

const invokedPath = process.argv[1] && resolve(process.argv[1])
if (invokedPath === fileURLToPath(import.meta.url)) {
  await seedAllData()
  console.log(`Seeded ${campusLocations.length} campus locations and ${getDemoUsers().length} users.`)
  db.close()
}
