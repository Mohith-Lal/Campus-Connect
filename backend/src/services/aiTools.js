import { z } from 'zod'
import db from '../config/db.js'
import { getAllFacultyAvailability, getFacultyAvailability } from './availabilityService.js'

const schemas = {
  searchFaculty: z.object({ query: z.string().trim().min(1).max(100) }).strict(),
  getFacultyAvailability: z.object({ facultyName: z.string().trim().min(1).max(100) }).strict(),
  getFacultyTimetable: z.object({ facultyName: z.string().trim().min(1).max(100) }).strict(),
  findFacultyBySubject: z.object({ subject: z.string().trim().min(1).max(100) }).strict(),
  listFreeFaculty: z.object({}).strict(),
  searchCampusLocations: z.object({ query: z.string().trim().max(100).optional().default('') }).strict(),
  getUpcomingEvents: z.object({ limit: z.number().int().min(1).max(10).optional().default(5) }).strict(),
  searchAnnouncements: z.object({
    query: z.string().trim().max(100).optional().default(''),
    category: z.enum(['academic', 'exam', 'assignment', 'class_update', 'event', 'general']).optional(),
    limit: z.number().int().min(1).max(10).optional().default(5),
  }).strict(),
}

const definitions = [
  ['searchFaculty', 'Search faculty by name, designation, or subject.', { query: { type: 'string' } }, ['query']],
  ['getFacultyAvailability', 'Get a faculty member current effective availability and destination.', { facultyName: { type: 'string' } }, ['facultyName']],
  ['getFacultyTimetable', 'Get a faculty member weekly timetable.', { facultyName: { type: 'string' } }, ['facultyName']],
  ['findFacultyBySubject', 'Find faculty who teach a subject and their current availability.', { subject: { type: 'string' } }, ['subject']],
  ['listFreeFaculty', 'List faculty who are currently available.', {}, []],
  ['searchCampusLocations', 'Search campus locations by name, category, or description.', { query: { type: 'string' } }, []],
  ['getUpcomingEvents', 'List upcoming scheduled campus events.', { limit: { type: 'integer', minimum: 1, maximum: 10 } }, []],
  ['searchAnnouncements', 'Search active campus announcements.', {
    query: { type: 'string' },
    category: { type: 'string', enum: ['academic', 'exam', 'assignment', 'class_update', 'event', 'general'] },
    limit: { type: 'integer', minimum: 1, maximum: 10 },
  }, []],
]

export const aiToolDefinitions = definitions.map(([name, description, properties, required]) => ({
  type: 'function',
  function: {
    name,
    description,
    parameters: { type: 'object', properties, required, additionalProperties: false },
  },
}))

function bounded(value, depth = 0) {
  if (typeof value === 'string') return value.slice(0, 500)
  if (Array.isArray(value)) return value.slice(0, 15).map((entry) => bounded(entry, depth + 1))
  if (value && typeof value === 'object' && depth < 4) {
    return Object.fromEntries(Object.entries(value).map(([key, entry]) => [key, bounded(entry, depth + 1)]))
  }
  if (value && typeof value === 'object') return '[omitted]'
  return value
}

function parseSubjects(value) {
  try { return JSON.parse(value) } catch { return [] }
}

function searchByFacultyName(name) {
  const exact = db.prepare(`
    SELECT id, name, designation, subjects, staff_room FROM faculty
    WHERE is_active = 1 AND name = ? COLLATE NOCASE LIMIT 1
  `).get(name)
  return exact || db.prepare(`
    SELECT id, name, designation, subjects, staff_room FROM faculty
    WHERE is_active = 1 AND name LIKE ? COLLATE NOCASE ORDER BY name COLLATE NOCASE LIMIT 1
  `).get(`%${name}%`)
}

function publicFaculty(row) {
  return { id: row.id, name: row.name, designation: row.designation, subjects: parseSubjects(row.subjects), staff_room: row.staff_room }
}

function currentFacultyInfo(row, now) {
  const availability = getFacultyAvailability(row.id, now)
  return {
    ...publicFaculty(row),
    status: availability.status,
    reason: availability.reason,
    until: availability.until,
    currentClass: availability.status === 'in_class'
      ? { subject: availability.subject, room: availability.room, until: availability.until }
      : null,
    nextClass: availability.nextClass,
    destination: availability.destination,
  }
}

export async function executeAiTool(name, rawArguments, { now = new Date() } = {}) {
  const schema = schemas[name]
  if (!schema) return { error: 'Unknown tool' }
  let args
  try {
    args = schema.parse(rawArguments)
  } catch {
    return { error: 'Invalid arguments for tool' }
  }

  switch (name) {
    case 'searchFaculty': {
      const q = `%${args.query}%`
      const rows = db.prepare(`
        SELECT id, name, designation, subjects, staff_room FROM faculty
        WHERE is_active = 1 AND (name LIKE ? COLLATE NOCASE OR designation LIKE ? COLLATE NOCASE OR subjects LIKE ? COLLATE NOCASE)
        ORDER BY name COLLATE NOCASE LIMIT 10
      `).all(q, q, q)
      return bounded(rows.map(publicFaculty))
    }
    case 'getFacultyAvailability': {
      const row = searchByFacultyName(args.facultyName)
      return row ? bounded(currentFacultyInfo(row, now)) : { found: false, message: 'No matching faculty member found' }
    }
    case 'getFacultyTimetable': {
      const row = searchByFacultyName(args.facultyName)
      if (!row) return { found: false, message: 'No matching faculty member found' }
      const timetable = db.prepare(`
        SELECT day_of_week, start_time, end_time, subject, room, section
        FROM timetable_entries WHERE faculty_id = ? ORDER BY day_of_week, start_time LIMIT 60
      `).all(row.id)
      return bounded({ faculty: { id: row.id, name: row.name }, timetable })
    }
    case 'findFacultyBySubject': {
      const rows = db.prepare(`SELECT id, name, designation, subjects, staff_room FROM faculty WHERE is_active = 1 ORDER BY name COLLATE NOCASE`).all()
      const found = rows.filter((row) => parseSubjects(row.subjects).some((subject) => String(subject).toLowerCase().includes(args.subject.toLowerCase())))
      return bounded(found.slice(0, 10).map((row) => currentFacultyInfo(row, now)))
    }
    case 'listFreeFaculty': {
      const availability = getAllFacultyAvailability(now).filter(({ status }) => status === 'available').slice(0, 10)
      return bounded(availability.map(({ faculty_id, name, status, reason, destination }) => ({ faculty_id, name, status, reason, destination })))
    }
    case 'searchCampusLocations': {
      const query = `%${args.query}%`
      const rows = db.prepare(`
        SELECT id, name, category, description, latitude, longitude FROM campus_locations
        WHERE is_active = 1 AND (? = '%%' OR name LIKE ? COLLATE NOCASE OR category LIKE ? COLLATE NOCASE OR description LIKE ? COLLATE NOCASE)
        ORDER BY name COLLATE NOCASE LIMIT 15
      `).all(query, query, query, query)
      return bounded(rows.map(({ latitude, longitude, ...location }) => ({ ...location, onMap: latitude !== null && longitude !== null })))
    }
    case 'getUpcomingEvents': {
      const rows = db.prepare(`
        SELECT title, description, venue, location_id, starts_at, ends_at, category
        FROM events WHERE is_active = 1 AND status = 'scheduled' AND datetime(starts_at) >= datetime(?)
        ORDER BY datetime(starts_at), id LIMIT ?
      `).all(now.toISOString(), args.limit)
      return bounded(rows)
    }
    case 'searchAnnouncements': {
      const conditions = ['a.is_active = 1']
      const values = []
      if (args.query) {
        conditions.push('(a.title LIKE ? COLLATE NOCASE OR a.body LIKE ? COLLATE NOCASE)')
        values.push(`%${args.query}%`, `%${args.query}%`)
      }
      if (args.category) { conditions.push('a.category = ?'); values.push(args.category) }
      values.push(args.limit)
      const rows = db.prepare(`
        SELECT a.title, a.body, a.category, a.is_pinned, a.created_at, u.name AS author_name, u.role AS author_role
        FROM announcements a JOIN users u ON u.id = a.created_by
        WHERE ${conditions.join(' AND ')} ORDER BY a.is_pinned DESC, a.created_at DESC, a.id DESC LIMIT ?
      `).all(...values)
      return bounded(rows.map((row) => ({ ...row, is_pinned: Boolean(row.is_pinned) })))
    }
    default: return { error: 'Unknown tool' }
  }
}
