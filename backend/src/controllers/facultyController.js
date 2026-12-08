import db from '../config/db.js'
import { httpError } from '../utils/httpError.js'
import { Buffer } from 'node:buffer'
import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { z } from 'zod'

function normalizedName(name) {
  return name
    .toLowerCase()
    .replace(/^(?:(?:prof(?:essor)?|dr|ms|mr)\.?\s*)+/i, '')
    .replace(/[^a-z0-9]/g, '')
}

function possibleDuplicateIds() {
  const rows = db.prepare('SELECT id,name FROM faculty WHERE is_active=1').all()
  const nameCounts = new Map()
  for (const row of rows) {
    const key = normalizedName(row.name)
    nameCounts.set(key, (nameCounts.get(key) || 0) + 1)
  }
  return new Set(rows.filter((row) => nameCounts.get(normalizedName(row.name)) > 1).map((row) => row.id))
}

function toFaculty(row, possibleDuplicate = false) {
  return {
    id: row.id,
    user_id: row.user_id,
    name: row.name,
    designation: row.designation,
    department: row.department,
    subjects: JSON.parse(row.subjects),
    staff_room: row.staff_room,
    phone: row.phone,
    photo_url: row.photo_url,
    official_email: row.official_email,
    profile_url: row.profile_url,
    verification_status: row.verification_status,
    account_linked: row.user_id !== null,
    possible_duplicate: possibleDuplicate,
    created_at: row.created_at,
    updated_at: row.updated_at,
  }
}

const facultyFields = `id,user_id,name,designation,department,subjects,staff_room,phone,photo_url,
  official_email,profile_url,verification_status,created_at,updated_at`

export function listFaculty(req, res) {
  const conditions = ['is_active = 1']
  const parameters = []

  if (req.query.q?.trim()) {
    conditions.push(`(
      name LIKE ? COLLATE NOCASE OR
      designation LIKE ? COLLATE NOCASE OR
      department LIKE ? COLLATE NOCASE OR
      official_email LIKE ? COLLATE NOCASE OR
      subjects LIKE ? COLLATE NOCASE
    )`)
    const query = `%${req.query.q.trim()}%`
    parameters.push(query, query, query, query, query)
  }

  let rows = db.prepare(`
    SELECT ${facultyFields}
    FROM faculty
    WHERE ${conditions.join(' AND ')}
    ORDER BY name COLLATE NOCASE
  `).all(...parameters)

  // Initials such as SAK and APN are useful for timetable-based faculty names.
  // Prefer an initials match when one exists, since short initial queries can
  // also occur inside another faculty member's surname.
  if (req.query.q?.trim()) {
    const initialsQuery = req.query.q.trim().replace(/[^a-z]/gi, '').toLowerCase()
    if (initialsQuery.length >= 2) {
      const initialsMatches = db.prepare(`
        SELECT ${facultyFields}
        FROM faculty
        WHERE is_active = 1
        ORDER BY name COLLATE NOCASE
      `).all().filter((row) => {
        const initials = row.name
          .split(/[^a-z0-9]+/i)
          .filter(Boolean)
          .filter((part) => !/^(prof|professor|dr|ms|mr)$/i.test(part))
          .map((part) => part[0])
          .join('')
          .toLowerCase()
        return initials.includes(initialsQuery)
      })
      if (initialsMatches.length > 0) rows = initialsMatches
    }
  }

  const duplicateIds = possibleDuplicateIds()
  res.json(rows.map((row) => toFaculty(row, duplicateIds.has(row.id))))
}

export function getFacultyMember(req, res, next) {
  const id = Number(req.params.id)
  const row = Number.isInteger(id) && id > 0
    ? db.prepare(`
        SELECT ${facultyFields}
        FROM faculty
        WHERE id = ? AND is_active = 1
      `).get(id)
    : null

  if (!row) {
    next(httpError(404, 'Faculty member not found'))
    return
  }

  res.json(toFaculty(row, possibleDuplicateIds().has(row.id)))
}

export function createFacultyMember(req, res, next) {
  const user = req.body.user_id ? db.prepare(`
    SELECT id, name
    FROM users
    WHERE id = ? AND role = 'faculty' AND is_active = 1
  `).get(req.body.user_id) : null
  if (req.body.user_id && !user) {
    next(httpError(400, 'An active faculty account is required'))
    return
  }

  let result
  try {
    result = db.prepare(`
      INSERT INTO faculty (
        user_id, name, designation, department, subjects, staff_room, phone, photo_url,
        official_email, profile_url, verification_status, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP)
    `).run(
      user?.id ?? null,
      req.body.name,
      req.body.designation,
      req.body.department,
      JSON.stringify(req.body.subjects),
      req.body.staff_room,
      req.body.phone,
      req.body.photo_url,
      req.body.official_email,
      req.body.profile_url,
      req.body.verification_status,
    )
  } catch (error) {
    if (error.code === 'SQLITE_CONSTRAINT_UNIQUE') {
      next(httpError(409, 'A faculty profile already exists for this user'))
      return
    }
    next(error)
    return
  }

  const row = db.prepare(`
    SELECT ${facultyFields}
    FROM faculty
    WHERE id = ? AND is_active = 1
  `).get(result.lastInsertRowid)
  res.status(201).json(toFaculty(row, possibleDuplicateIds().has(row.id)))
}

export function updateFacultyMember(req, res, next) {
  const id = Number(req.params.id)
  if (!Number.isInteger(id) || id < 1) {
    next(httpError(404, 'Faculty member not found'))
    return
  }

  let linkedUserId
  if (req.body.user_id !== undefined) {
    if (req.body.user_id === null) {
      linkedUserId = null
    } else {
      const linkedUser = db.prepare(`
        SELECT id FROM users WHERE id = ? AND role = 'faculty' AND is_active = 1
      `).get(req.body.user_id)
      if (!linkedUser) {
        next(httpError(400, 'An active faculty account is required'))
        return
      }
      linkedUserId = linkedUser.id
    }
  }

  let result
  try {
    result = db.prepare(`
    UPDATE faculty
    SET name = ?, designation = ?, department = ?, subjects = ?,
        staff_room = ?, phone = ?, photo_url = ?, official_email = ?,
        profile_url = ?, verification_status = ?,
        user_id = COALESCE(?, user_id), updated_at = CURRENT_TIMESTAMP
    WHERE id = ? AND is_active = 1
  `).run(
    req.body.name,
    req.body.designation,
    req.body.department,
    JSON.stringify(req.body.subjects),
    req.body.staff_room,
    req.body.phone,
    req.body.photo_url,
    req.body.official_email ?? null,
    req.body.profile_url ?? null,
    req.body.verification_status ?? 'needs_verification',
    linkedUserId === undefined ? null : linkedUserId,
    id,
  )
  } catch (error) {
    if (error.code === 'SQLITE_CONSTRAINT_UNIQUE') {
      next(httpError(409, 'This email or faculty account is already linked'))
      return
    }
    next(error)
    return
  }
  if (result.changes === 0) {
    next(httpError(404, 'Faculty member not found'))
    return
  }

  const row = db.prepare(`
    SELECT ${facultyFields}
    FROM faculty
    WHERE id = ? AND is_active = 1
  `).get(id)
  res.json(toFaculty(row, possibleDuplicateIds().has(row.id)))
}

export function listLinkableFacultyAccounts(req, res) {
  const currentProfileId = Number(req.query.profileId) || -1
  const rows = db.prepare(`
    SELECT u.id, u.name, u.email
    FROM users u
    WHERE u.role='faculty' AND u.is_active=1
      AND (NOT EXISTS (SELECT 1 FROM faculty f WHERE f.user_id=u.id AND f.is_active=1)
        OR EXISTS (SELECT 1 FROM faculty f WHERE f.user_id=u.id AND f.id=?))
    ORDER BY u.name COLLATE NOCASE
  `).all(currentProfileId)
  res.json(rows)
}

const photoUploadSchema = z.object({
  buffer: z.instanceof(Buffer).refine((buffer) => buffer.length > 0 && buffer.length <= 3 * 1024 * 1024),
  contentType: z.enum(['image/jpeg', 'image/png', 'image/webp']),
})

export function uploadFacultyPhoto(req, res, next) {
  const parsedId = Number(req.params.id)
  const photo = photoUploadSchema.safeParse({ buffer: req.body, contentType: req.headers['content-type'] })
  if (!Number.isInteger(parsedId) || parsedId < 1) return next(httpError(404, 'Faculty member not found'))
  if (!photo.success) return next(httpError(400, 'Upload a JPEG, PNG, or WebP image up to 3 MB'))
  const signatures = {
    'image/jpeg': photo.data.buffer.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff])),
    'image/png': photo.data.buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])),
    'image/webp': photo.data.buffer.subarray(0, 4).toString() === 'RIFF'
      && photo.data.buffer.subarray(8, 12).toString() === 'WEBP',
  }
  if (!signatures[photo.data.contentType]) return next(httpError(400, 'The uploaded file does not match its image type'))

  const ext = { 'image/jpeg': '.jpg', 'image/png': '.png', 'image/webp': '.webp' }[photo.data.contentType]
  const photoDirectory = resolve(dirname(fileURLToPath(import.meta.url)), '../../../public/faculty')
  const filename = `faculty-${parsedId}${ext}`
  try {
    const current = db.prepare('SELECT id FROM faculty WHERE id=? AND is_active=1').get(parsedId)
    if (!current) return next(httpError(404, 'Faculty member not found'))
    mkdirSync(photoDirectory, { recursive: true })
    writeFileSync(resolve(photoDirectory, filename), photo.data.buffer)
    db.prepare(`UPDATE faculty SET photo_url=?,
      verification_status=CASE WHEN verification_status='missing_photo' THEN 'needs_verification' ELSE verification_status END,
      updated_at=CURRENT_TIMESTAMP WHERE id=?`).run(`/faculty/${filename}`, parsedId)
    const row = db.prepare(`SELECT ${facultyFields} FROM faculty WHERE id=?`).get(parsedId)
    res.json(toFaculty(row, possibleDuplicateIds().has(row.id)))
  } catch (error) { next(error) }
}

export function deleteFacultyMember(req, res, next) {
  const id = Number(req.params.id)
  const result = Number.isInteger(id) && id > 0
    ? db.prepare(`
        UPDATE faculty
        SET is_active = 0
        WHERE id = ? AND is_active = 1
      `).run(id)
    : { changes: 0 }

  if (result.changes === 0) {
    next(httpError(404, 'Faculty member not found'))
    return
  }

  res.json({ status: 'ok' })
}
