import db from '../config/db.js'
import { httpError } from '../utils/httpError.js'

function toFaculty(row) {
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
  }
}

export function listFaculty(req, res) {
  const conditions = ['is_active = 1']
  const parameters = []

  if (req.query.q?.trim()) {
    conditions.push(`(
      name LIKE ? COLLATE NOCASE OR
      designation LIKE ? COLLATE NOCASE OR
      subjects LIKE ? COLLATE NOCASE
    )`)
    const query = `%${req.query.q.trim()}%`
    parameters.push(query, query, query)
  }

  const rows = db.prepare(`
    SELECT id, user_id, name, designation, department, subjects, staff_room, phone, photo_url
    FROM faculty
    WHERE ${conditions.join(' AND ')}
    ORDER BY name COLLATE NOCASE
  `).all(...parameters)

  res.json(rows.map(toFaculty))
}

export function getFacultyMember(req, res, next) {
  const id = Number(req.params.id)
  const row = Number.isInteger(id) && id > 0
    ? db.prepare(`
        SELECT id, user_id, name, designation, department, subjects, staff_room, phone, photo_url
        FROM faculty
        WHERE id = ? AND is_active = 1
      `).get(id)
    : null

  if (!row) {
    next(httpError(404, 'Faculty member not found'))
    return
  }

  res.json(toFaculty(row))
}

export function createFacultyMember(req, res, next) {
  const user = db.prepare(`
    SELECT id, name
    FROM users
    WHERE id = ? AND role = 'faculty' AND is_active = 1
  `).get(req.body.user_id)
  if (!user) {
    next(httpError(400, 'An active faculty account is required'))
    return
  }

  try {
    db.prepare(`
      INSERT INTO faculty (
        user_id, name, designation, department, subjects, staff_room, phone, photo_url
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      user.id,
      req.body.name,
      req.body.designation,
      req.body.department,
      JSON.stringify(req.body.subjects),
      req.body.staff_room,
      req.body.phone,
      req.body.photo_url,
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
    SELECT id, user_id, name, designation, department, subjects, staff_room, phone, photo_url
    FROM faculty
    WHERE user_id = ? AND is_active = 1
  `).get(user.id)
  res.status(201).json(toFaculty(row))
}

export function updateFacultyMember(req, res, next) {
  const id = Number(req.params.id)
  if (!Number.isInteger(id) || id < 1) {
    next(httpError(404, 'Faculty member not found'))
    return
  }

  const result = db.prepare(`
    UPDATE faculty
    SET name = ?, designation = ?, department = ?, subjects = ?,
        staff_room = ?, phone = ?, photo_url = ?
    WHERE id = ? AND is_active = 1
  `).run(
    req.body.name,
    req.body.designation,
    req.body.department,
    JSON.stringify(req.body.subjects),
    req.body.staff_room,
    req.body.phone,
    req.body.photo_url,
    id,
  )
  if (result.changes === 0) {
    next(httpError(404, 'Faculty member not found'))
    return
  }

  const row = db.prepare(`
    SELECT id, user_id, name, designation, department, subjects, staff_room, phone, photo_url
    FROM faculty
    WHERE id = ? AND is_active = 1
  `).get(id)
  res.json(toFaculty(row))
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
