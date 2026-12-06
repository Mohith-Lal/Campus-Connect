import db from '../src/config/db.js'

// 5th Sem B.E, Section N, Division 5, CSE, Class Room BSN-CR-101, W.E.F. 28-08-2026
export const timetableSeedTitle =
  '5th Sem B.E, Section N, Division 5, CSE, Class Room BSN-CR-101, W.E.F. 28-08-2026'

export const timetableSeedKey = '5N-2026-08-28'

export const timetableSeedEntries = [
  { email: 'mamatha@gmail.com', subject: 'TOC', day: 1, start: '09:25', end: '10:20', room: 'BSN-CR-101' },
  { email: 'mamatha@gmail.com', subject: 'TOC', day: 2, start: '09:25', end: '10:20', room: 'BSN-CR-101' },
  { email: 'mamatha@gmail.com', subject: 'TOC', day: 3, start: '09:25', end: '10:20', room: 'BSN-CR-101' },
  { email: 'mamatha@gmail.com', subject: 'TOC', day: 4, start: '08:30', end: '09:25', room: 'BSN-CR-101' },

  { email: 'chandrashekhar@gmail.com', subject: 'SEPM', day: 1, start: '10:40', end: '11:35', room: 'BSN-CR-101' },
  { email: 'chandrashekhar@gmail.com', subject: 'SEPM', day: 2, start: '08:30', end: '09:25', room: 'BSN-CR-101' },
  { email: 'chandrashekhar@gmail.com', subject: 'SEPM', day: 4, start: '09:25', end: '10:20', room: 'BSN-CR-101' },
  { email: 'chandrashekhar@gmail.com', subject: 'Mini Project', day: 2, start: '13:25', end: '16:10', room: null },
  { email: 'chandrashekhar@gmail.com', subject: 'Mini Project', day: 4, start: '13:25', end: '16:10', room: null },

  { email: 'geethapatil@gmail.com', subject: 'CN', day: 2, start: '10:40', end: '11:35', room: 'BSN-CR-101' },
  { email: 'geethapatil@gmail.com', subject: 'CN', day: 3, start: '08:30', end: '09:25', room: 'BSN-CR-101' },
  { email: 'geethapatil@gmail.com', subject: 'CN', day: 5, start: '09:25', end: '10:20', room: 'BSN-CR-101' },
  { email: 'geethapatil@gmail.com', subject: 'CN Lab', day: 1, start: '13:25', end: '15:15', room: '307' },
  { email: 'geethapatil@gmail.com', subject: 'CN Lab', day: 3, start: '10:40', end: '12:30', room: '307' },

  { email: 'nagasushma@gmail.com', subject: 'RMIPR', day: 4, start: '10:40', end: '11:35', room: 'BSN-CR-101' },
  { email: 'nagasushma@gmail.com', subject: 'RMIPR', day: 5, start: '08:30', end: '09:25', room: 'BSN-CR-101' },

  { email: 'saritha@gmail.com', subject: 'Professional Elective (AI)', day: 1, start: '08:30', end: '09:25', room: null },
  { email: 'saritha@gmail.com', subject: 'Professional Elective (AI)', day: 2, start: '11:35', end: '12:30', room: null },
  { email: 'saritha@gmail.com', subject: 'Professional Elective (AI)', day: 5, start: '10:40', end: '11:35', room: null },

  { email: 'arnab@gmail.com', subject: 'Professional Elective', day: 1, start: '08:30', end: '09:25', room: null },
  { email: 'arnab@gmail.com', subject: 'Professional Elective', day: 2, start: '11:35', end: '12:30', room: null },
  { email: 'arnab@gmail.com', subject: 'Professional Elective', day: 5, start: '10:40', end: '11:35', room: null },
]

const getFaculty = db.prepare(`
  SELECT f.id
  FROM faculty f
  JOIN users u ON u.id = f.user_id
  WHERE u.email = ? COLLATE NOCASE AND u.role = 'faculty'
`)

const deleteSeededEntries = db.prepare(`
  DELETE FROM timetable_entries
  WHERE is_seeded = 1 AND seed_key = ?
`)

const insertSeededEntry = db.prepare(`
  INSERT INTO timetable_entries (
    faculty_id, section, subject, day_of_week, start_time, end_time,
    room, is_seeded, seed_key
  ) VALUES (?, '5N', ?, ?, ?, ?, ?, 1, ?)
`)

export function seedTimetable() {
  const seed = db.transaction(() => {
    deleteSeededEntries.run(timetableSeedKey)

    for (const entry of timetableSeedEntries) {
      const faculty = getFaculty.get(entry.email)
      if (!faculty) {
        throw new Error(`Faculty profile not found for ${entry.email}`)
      }
      insertSeededEntry.run(
        faculty.id,
        entry.subject,
        entry.day,
        entry.start,
        entry.end,
        entry.room,
        timetableSeedKey,
      )
    }
  })

  seed()
  return timetableSeedEntries.length
}
