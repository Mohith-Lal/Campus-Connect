import db from '../config/db.js'
import { httpError } from '../utils/httpError.js'
import {
  announcementCreateSchema,
  announcementQuerySchema,
  announcementUpdateSchema,
} from '../validators/contentSchemas.js'

const announcementSelect = `
  SELECT a.id, a.title, a.body, a.category, a.is_pinned, a.created_by,
         a.created_at, a.updated_at, u.name AS author_name, u.role AS author_role
  FROM announcements a
  JOIN users u ON u.id = a.created_by
`

function toAnnouncement(row) {
  return { ...row, is_pinned: Boolean(row.is_pinned) }
}

function validId(value) {
  const id = Number(value)
  return Number.isInteger(id) && id > 0 ? id : null
}

export function listAnnouncements(req, res, next) {
  const parsed = announcementQuerySchema.safeParse(req.query)
  if (!parsed.success) {
    next(httpError(400, parsed.error.issues[0]?.message || 'Invalid query parameters'))
    return
  }
  const { category, limit } = parsed.data
  const where = ['a.is_active = 1']
  const values = []
  if (category) {
    where.push('a.category = ?')
    values.push(category)
  }
  let sql = `${announcementSelect} WHERE ${where.join(' AND ')} ORDER BY a.is_pinned DESC, a.created_at DESC, a.id DESC`
  if (limit) {
    sql += ' LIMIT ?'
    values.push(limit)
  }
  res.json(db.prepare(sql).all(...values).map(toAnnouncement))
}

export function getAnnouncement(req, res, next) {
  const id = validId(req.params.id)
  const row = id && db.prepare(`${announcementSelect} WHERE a.id = ? AND a.is_active = 1`).get(id)
  if (!row) {
    next(httpError(404, 'Announcement not found'))
    return
  }
  res.json(toAnnouncement(row))
}

export function createAnnouncement(req, res, next) {
  const parsed = announcementCreateSchema.safeParse(req.body)
  if (!parsed.success) {
    next(httpError(400, parsed.error.issues[0]?.message || 'Invalid request body'))
    return
  }
  if (req.user.role !== 'admin' && Object.hasOwn(parsed.data, 'is_pinned')) {
    next(httpError(403, 'Only admins can set pinned announcements'))
    return
  }
  try {
    const result = db.prepare(`
      INSERT INTO announcements (title, body, category, is_pinned, created_by)
      VALUES (?, ?, ?, ?, ?)
    `).run(
      parsed.data.title,
      parsed.data.body,
      parsed.data.category,
      req.user.role === 'admin' && parsed.data.is_pinned ? 1 : 0,
      req.user.id,
    )
    const row = db.prepare(`${announcementSelect} WHERE a.id = ?`).get(result.lastInsertRowid)
    res.status(201).json(toAnnouncement(row))
  } catch (error) {
    next(error)
  }
}

export function updateAnnouncement(req, res, next) {
  const id = validId(req.params.id)
  const parsed = announcementUpdateSchema.safeParse(req.body)
  if (!parsed.success) {
    next(httpError(400, parsed.error.issues[0]?.message || 'Invalid request body'))
    return
  }
  if (!id) {
    next(httpError(404, 'Announcement not found'))
    return
  }
  if (req.user.role !== 'admin' && Object.hasOwn(parsed.data, 'is_pinned')) {
    next(httpError(403, 'Only admins can set pinned announcements'))
    return
  }
  const current = db.prepare('SELECT created_by FROM announcements WHERE id = ? AND is_active = 1').get(id)
  if (!current) {
    next(httpError(404, 'Announcement not found'))
    return
  }
  if (req.user.role !== 'admin' && current.created_by !== req.user.id) {
    next(httpError(403, 'You can only edit your own announcements'))
    return
  }

  const columns = { title: 'title', body: 'body', category: 'category', is_pinned: 'is_pinned' }
  const entries = Object.entries(parsed.data)
  const assignments = entries.map(([key]) => `${columns[key]} = ?`)
  const values = entries.map(([key, value]) => key === 'is_pinned' ? (value ? 1 : 0) : value)
  assignments.push('updated_at = CURRENT_TIMESTAMP')
  values.push(id)
  try {
    db.prepare(`UPDATE announcements SET ${assignments.join(', ')} WHERE id = ? AND is_active = 1`).run(...values)
    const row = db.prepare(`${announcementSelect} WHERE a.id = ?`).get(id)
    res.json(toAnnouncement(row))
  } catch (error) {
    next(error)
  }
}

export function deleteAnnouncement(req, res, next) {
  const id = validId(req.params.id)
  const current = id && db.prepare('SELECT created_by FROM announcements WHERE id = ? AND is_active = 1').get(id)
  if (!current) {
    next(httpError(404, 'Announcement not found'))
    return
  }
  if (req.user.role !== 'admin' && current.created_by !== req.user.id) {
    next(httpError(403, 'You can only delete your own announcements'))
    return
  }
  db.prepare('UPDATE announcements SET is_active = 0, updated_at = CURRENT_TIMESTAMP WHERE id = ?').run(id)
  res.json({ status: 'ok' })
}
