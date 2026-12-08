import db from '../src/config/db.js'
import { existsSync } from 'node:fs'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { facultyDirectoryImport } from './facultyDirectoryImport.js'
import { seedFacultyProfiles, seedImportedFacultyDirectory } from './seed.js'

function count(sql) {
  return db.prepare(sql).get().count
}

const before = {
  faculty: count('SELECT COUNT(*) AS count FROM faculty'),
  linked: count('SELECT COUNT(*) AS count FROM faculty WHERE user_id IS NOT NULL'),
  facultyAccounts: count("SELECT COUNT(*) AS count FROM users WHERE role='faculty'"),
  timetables: count('SELECT COUNT(*) AS count FROM timetable_entries'),
}
const directoryMatchesBefore = facultyDirectoryImport.filter((profile) => db.prepare(`
  SELECT id FROM faculty
  WHERE source_key = ? OR (? IS NOT NULL AND official_email = ? COLLATE NOCASE)
`).get(profile.source_key, profile.official_email, profile.official_email)).length
const linkedTimetableSnapshot = () => db.prepare(`
  SELECT f.id,f.user_id,COUNT(t.id) AS timetable_rows
  FROM faculty f LEFT JOIN timetable_entries t ON t.faculty_id=f.id
  WHERE f.user_id IS NOT NULL
  GROUP BY f.id,f.user_id
  ORDER BY f.id
`).all()
const linkedTimetablesBefore = linkedTimetableSnapshot()

seedFacultyProfiles()
seedImportedFacultyDirectory()

const after = {
  faculty: count('SELECT COUNT(*) AS count FROM faculty'),
  linked: count('SELECT COUNT(*) AS count FROM faculty WHERE user_id IS NOT NULL'),
  facultyAccounts: count("SELECT COUNT(*) AS count FROM users WHERE role='faculty'"),
  timetables: count('SELECT COUNT(*) AS count FROM timetable_entries'),
  requiringVerification: count("SELECT COUNT(*) AS count FROM faculty WHERE verification_status <> 'verified'"),
  missingPhotos: count("SELECT COUNT(*) AS count FROM faculty WHERE photo_url IS NULL OR trim(photo_url) = ''"),
  profilesWithPhotos: count("SELECT COUNT(*) AS count FROM faculty WHERE photo_url IS NOT NULL AND trim(photo_url) <> ''"),
  localPhotoAssets: facultyDirectoryImport.filter((profile) => profile.photo_url?.startsWith('/')
    && existsSync(resolve(fileURLToPath(new URL('../../public', import.meta.url)), `.${profile.photo_url}`))).length,
  remotePhotoReferences: facultyDirectoryImport.filter((profile) => profile.photo_url?.startsWith('http')).length,
  duplicateSourceKeys: count(`SELECT COUNT(*) AS count FROM (
    SELECT source_key FROM faculty WHERE source_key IS NOT NULL
    GROUP BY source_key HAVING COUNT(*) > 1
  )`),
  linkedTimetableRowsPreserved: JSON.stringify(linkedTimetableSnapshot()) === JSON.stringify(linkedTimetablesBefore),
  foreignKeyErrors: db.pragma('foreign_key_check').length,
}

console.log(JSON.stringify({
  officialDirectoryProfiles: facultyDirectoryImport.length,
  matchedExistingProfiles: directoryMatchesBefore,
  newlyImportedProfiles: Math.max(0, after.faculty - before.faculty),
  before,
  after,
}, null, 2))
db.close()
