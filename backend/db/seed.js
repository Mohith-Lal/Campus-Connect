import bcrypt from 'bcryptjs'
import process from 'node:process'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import campusLocations from '../../src/data/campusLocations.js'
import db from '../src/config/db.js'
import { seedTimetable, timetableSeedEntries } from './timetableSeed.js'
import { seedSampleContent, sampleAnnouncementCount, sampleEventCount } from './announcementsSeed.js'
import { seedAcademicCalendarHolidays } from './academicCalendarSeed.js'
import { seededDefaultPasswords } from '../src/config/seedDefaults.js'
import { facultyDirectoryImport } from './facultyDirectoryImport.js'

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
    name: 'Dr. K T Chandrashekara',
    designation: 'Associate Professor',
    official_email: 'chandru@bmsit.in',
    profile_url: 'https://bmsit.ac.in/dep-cse.php',
    subjects: ['SEPM'],
    staff_room: 'Lab Block, 6th Floor (Staff Room)',
    phone: null,
    photo_url: '/faculty/chandrashekara.png',
  },
  {
    email: 'mamatha@gmail.com',
    name: 'Prof. Mamatha M',
    designation: 'Assistant Professor',
    official_email: null,
    profile_url: 'https://bmsit.ac.in/dep-cse.php',
    subjects: ['TOC'],
    staff_room: 'Lab Block, 6th Floor (Staff Room)',
    phone: null,
    photo_url: null,
  },
  {
    email: 'geethapatil@gmail.com',
    name: 'Dr. Geeta Amol Patil',
    designation: 'Associate Professor',
    official_email: null,
    profile_url: 'https://bmsit.ac.in/dep-cse.php',
    subjects: ['CN'],
    staff_room: 'Lab Block, 6th Floor (Staff Room)',
    phone: null,
    photo_url: '/faculty/geeta-amol-patil.png',
  },
  {
    email: 'nagasushma@gmail.com',
    name: 'Prof. S Nagasushma Kothapalli',
    designation: 'Assistant Professor',
    official_email: 'nagasushma@bmsit.in',
    profile_url: 'https://bmsit.ac.in/dep-cse.php',
    subjects: ['RMIPR'],
    staff_room: 'Lab Block, 6th Floor (Staff Room)',
    phone: null,
    photo_url: 'https://bmsit.ac.in/admin/photo/faculty/9/272.jpg',
  },
  {
    email: 'saritha@gmail.com',
    name: 'Prof. Saritha A K',
    designation: 'Assistant Professor',
    official_email: 'saritha.ak@bmsit.in',
    profile_url: 'https://bmsit.ac.in/dep-cse.php',
    subjects: ['AI'],
    staff_room: 'Lab Block, 6th Floor (Staff Room)',
    phone: null,
    photo_url: 'https://bmsit.ac.in/admin/photo/faculty/9/239.jpg',
  },
  {
    email: 'arnab@gmail.com',
    name: 'Prof. Arnab Panda',
    designation: 'Assistant Professor',
    official_email: null,
    profile_url: 'https://bmsit.ac.in/dep-cse.php',
    subjects: ['Lab'],
    staff_room: 'Lab Block, 6th Floor (Staff Room)',
    phone: null,
    photo_url: null,
  },
]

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
    user_id, name, designation, department, subjects, staff_room, phone, photo_url,
    official_email, profile_url, source_key, verification_status, updated_at
  ) VALUES (
    @user_id, @name, @designation, 'Computer Science & Engineering', @subjects, @staff_room, @phone, @photo_url,
    @official_email, @profile_url, @source_key, @verification_status, CURRENT_TIMESTAMP
  )
  ON CONFLICT(user_id) DO UPDATE SET
    name = excluded.name,
    department = excluded.department,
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
    END,
    official_email = COALESCE(excluded.official_email, faculty.official_email),
    profile_url = COALESCE(excluded.profile_url, faculty.profile_url),
    source_key = COALESCE(excluded.source_key, faculty.source_key),
    verification_status = excluded.verification_status,
    updated_at = CURRENT_TIMESTAMP
`)

const insertImportedFaculty = db.prepare(`
  INSERT OR IGNORE INTO faculty (
    name, designation, department, subjects, photo_url, official_email,
    profile_url, source_key, verification_status
  ) VALUES (?, ?, ?, '[]', ?, ?, ?, ?, ?)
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
      Object.entries(seededDefaultPasswords).map(async ([role, password]) => [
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
        official_email: profile.official_email,
        profile_url: profile.profile_url,
        source_key: `bmsit-cse:${profile.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')}`,
        verification_status: profile.photo_url ? 'verified' : 'missing_photo',
      })
      updateFacultyUserName.run(profile.name, user.id)
    }
  })

  seedAll(facultyDirectoryDetails)
}

export function seedImportedFacultyDirectory() {
  const importAll = db.transaction((profiles) => {
    for (const profile of profiles) {
      const existingByEmail = profile.official_email
        ? db.prepare('SELECT id FROM faculty WHERE official_email = ? COLLATE NOCASE').get(profile.official_email)
        : null
      if (existingByEmail) continue
      insertImportedFaculty.run(
        profile.name,
        profile.designation,
        profile.department,
        profile.photo_url,
        profile.official_email,
        profile.profile_url,
        profile.source_key,
        profile.verification_status,
      )
    }
  })
  importAll(facultyDirectoryImport)
}

export async function seedAllData() {
  seedCampusLocations()
  await seedDemoUsers()
  seedFacultyProfiles()
  seedImportedFacultyDirectory()
  seedAcademicCalendarHolidays()
  seedTimetable()
  seedSampleContent()
}

const invokedPath = process.argv[1] && resolve(process.argv[1])
if (invokedPath === fileURLToPath(import.meta.url)) {
  await seedAllData()
  console.log(
    `Seeded ${campusLocations.length} campus locations, ${getDemoUsers().length} users, ${facultyDirectoryImport.length} BMSIT CSE directory records, ${facultyDirectoryDetails.length} linked faculty accounts, ${timetableSeedEntries.length} timetable entries, ${sampleAnnouncementCount} sample announcements, and ${sampleEventCount} sample events.`,
  )
  db.close()
}
