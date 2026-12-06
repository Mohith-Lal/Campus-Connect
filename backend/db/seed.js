import bcrypt from 'bcryptjs'
import process from 'node:process'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import campusLocations from '../../src/data/campusLocations.js'
import db from '../src/config/db.js'
import { seedTimetable, timetableSeedEntries } from './timetableSeed.js'
import { seedSampleContent, sampleAnnouncementCount, sampleEventCount } from './announcementsSeed.js'
import { seedAcademicCalendarHolidays } from './academicCalendarSeed.js'

// Faculty accounts: add or update demo faculty accounts here.
export const facultyAccounts = [
  { name: 'Chandrashekhar', email: 'chandrashekhar@gmail.com' },
  { name: 'Mamatha', email: 'mamatha@gmail.com' },
  { name: 'Geetha Patil', email: 'geethapatil@gmail.com' },
  { name: 'Naga Sushma', email: 'nagasushma@gmail.com' },
  { name: 'Saritha', email: 'saritha@gmail.com' },
  { name: 'Arnab', email: 'arnab@gmail.com' },
]

// Faculty directory details: blank values preserve database edits on later seeds.
export const facultyDirectoryDetails = [
  {
    email: 'chandrashekhar@gmail.com',
    name: 'Chandrashekhar',
    designation: 'Assistant Professor',
    subjects: ['SEPM'],
    staff_room: 'Lab Block, 6th Floor (Staff Room)',
    phone: null,
    photo_url: null,
  },
  {
    email: 'mamatha@gmail.com',
    name: 'Mamatha',
    designation: 'Assistant Professor',
    subjects: ['TOC'],
    staff_room: 'Lab Block, 6th Floor (Staff Room)',
    phone: null,
    photo_url: null,
  },
  {
    email: 'geethapatil@gmail.com',
    name: 'Geetha Patil',
    designation: 'Assistant Professor',
    subjects: ['CN'],
    staff_room: 'Lab Block, 6th Floor (Staff Room)',
    phone: null,
    photo_url: null,
  },
  {
    email: 'nagasushma@gmail.com',
    name: 'Naga Sushma',
    designation: 'Assistant Professor',
    subjects: ['RMIPR'],
    staff_room: 'Lab Block, 6th Floor (Staff Room)',
    phone: null,
    photo_url: null,
  },
  {
    email: 'saritha@gmail.com',
    name: 'Saritha',
    designation: 'Assistant Professor',
    subjects: ['AI'],
    staff_room: 'Lab Block, 6th Floor (Staff Room)',
    phone: null,
    photo_url: null,
  },
  {
    email: 'arnab@gmail.com',
    name: 'Arnab',
    designation: 'Assistant Professor',
    subjects: ['Lab'],
    staff_room: 'Lab Block, 6th Floor (Staff Room)',
    phone: null,
    photo_url: null,
  },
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

const getFacultyUser = db.prepare(`
  SELECT id
  FROM users
  WHERE email = ? COLLATE NOCASE AND role = 'faculty'
`)

const updateFacultyUserName = db.prepare('UPDATE users SET name = ? WHERE id = ?')

const upsertFacultyProfile = db.prepare(`
  INSERT INTO faculty (
    user_id, name, designation, subjects, staff_room, phone, photo_url
  ) VALUES (
    @user_id, @name, @designation, @subjects, @staff_room, @phone, @photo_url
  )
  ON CONFLICT(user_id) DO UPDATE SET
    name = excluded.name,
    designation = CASE
      WHEN excluded.designation IS NULL OR trim(excluded.designation) = ''
        THEN faculty.designation
      ELSE excluded.designation
    END,
    subjects = CASE
      WHEN excluded.subjects = '[]' THEN faculty.subjects
      ELSE excluded.subjects
    END,
    staff_room = CASE
      WHEN excluded.staff_room IS NULL OR trim(excluded.staff_room) = ''
        THEN faculty.staff_room
      ELSE excluded.staff_room
    END,
    phone = CASE
      WHEN excluded.phone IS NULL OR trim(excluded.phone) = ''
        THEN faculty.phone
      ELSE excluded.phone
    END,
    photo_url = CASE
      WHEN excluded.photo_url IS NULL OR trim(excluded.photo_url) = ''
        THEN faculty.photo_url
      ELSE excluded.photo_url
    END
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

export function seedFacultyProfiles() {
  const seedAll = db.transaction((profiles) => {
    for (const profile of profiles) {
      const user = getFacultyUser.get(profile.email.toLowerCase())
      if (!user) {
        throw new Error(`Faculty user not found for ${profile.email}`)
      }

      upsertFacultyProfile.run({
        user_id: user.id,
        name: profile.name,
        designation: profile.designation,
        subjects: JSON.stringify(profile.subjects ?? []),
        staff_room: profile.staff_room,
        phone: profile.phone,
        photo_url: profile.photo_url,
      })
      updateFacultyUserName.run(profile.name, user.id)
    }
  })

  seedAll(facultyDirectoryDetails)
}

export async function seedAllData() {
  seedCampusLocations()
  await seedDemoUsers()
  seedFacultyProfiles()
  seedAcademicCalendarHolidays()
  seedTimetable()
  seedSampleContent()
}

const invokedPath = process.argv[1] && resolve(process.argv[1])
if (invokedPath === fileURLToPath(import.meta.url)) {
  await seedAllData()
  console.log(
    `Seeded ${campusLocations.length} campus locations, ${getDemoUsers().length} users, ${facultyDirectoryDetails.length} faculty profiles, ${timetableSeedEntries.length} timetable entries, ${sampleAnnouncementCount} sample announcements, and ${sampleEventCount} sample events.`,
  )
  db.close()
}
