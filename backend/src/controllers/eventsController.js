import db from '../config/db.js'
import { httpError } from '../utils/httpError.js'
import {
  eventCreateSchema,
  eventQuerySchema,
  eventUpdateSchema,
} from '../validators/contentSchemas.js'

const eventSelect = `
  SELECT e.id, e.title, e.description, e.venue, e.location_id, e.starts_at,
         e.ends_at, e.category, e.organizer, e.registration_url, e.status,
         e.created_by, e.created_at, e.updated_at, u.name AS creator_name,
         CASE WHEN eb.event_id IS NULL THEN 0 ELSE 1 END AS is_bookmarked
  FROM events e
  JOIN users u ON u.id = e.created_by
  LEFT JOIN event_bookmarks eb ON eb.event_id = e.id AND eb.user_id = ?
`

function toEvent(row) {
  return { ...row, is_bookmarked: Boolean(row.is_bookmarked) }
}

function validId(value) {
  const id = Number(value)
  return Number.isInteger(id) && id > 0 ? id : null
}

function locationExists(locationId) {
  return locationId == null || Boolean(
    db.prepare('SELECT 1 FROM campus_locations WHERE id = ? AND is_active = 1').get(locationId),
  )
}

function dateRangeValid(startsAt, endsAt) {
  return !endsAt || new Date(endsAt) > new Date(startsAt)
}

function buildEventList(userId, filters, { bookmarkedOnly = false } = {}) {
  const where = ['e.is_active = 1']
  const values = [userId]
  if (bookmarkedOnly) where.push('eb.event_id IS NOT NULL')
  if (filters.category) {
    where.push('e.category = ?')
    values.push(filters.category)
  }
  if (filters.upcoming === 'true') {
    where.push('datetime(COALESCE(e.ends_at, e.starts_at)) >= datetime(?)')
    values.push(new Date().toISOString())
  }
  const order = filters.upcoming === 'true'
    ? 'datetime(e.starts_at) ASC, e.id ASC'
    : 'datetime(e.starts_at) DESC, e.id DESC'
  let sql = `${eventSelect} WHERE ${where.join(' AND ')} ORDER BY ${order}`
  if (filters.limit) {
    sql += ' LIMIT ?'
    values.push(filters.limit)
  }
  return db.prepare(sql).all(...values).map(toEvent)
}

export function listEvents(req, res, next) {
  const parsed = eventQuerySchema.safeParse(req.query)
  if (!parsed.success) {
    next(httpError(400, parsed.error.issues[0]?.message || 'Invalid query parameters'))
    return
  }
  res.json(buildEventList(req.user.id, parsed.data))
}

export function listBookmarkedEvents(req, res, next) {
  const parsed = eventQuerySchema.safeParse(req.query)
  if (!parsed.success) {
    next(httpError(400, parsed.error.issues[0]?.message || 'Invalid query parameters'))
    return
  }
  res.json(buildEventList(req.user.id, parsed.data, { bookmarkedOnly: true }))
}

export function getEvent(req, res, next) {
  const id = validId(req.params.id)
  const row = id && db.prepare(`${eventSelect} WHERE e.id = ? AND e.is_active = 1`).get(req.user.id, id)
  if (!row) {
    next(httpError(404, 'Event not found'))
    return
  }
  res.json(toEvent(row))
}

export function createEvent(req, res, next) {
  const parsed = eventCreateSchema.safeParse(req.body)
  if (!parsed.success) {
    next(httpError(400, parsed.error.issues[0]?.message || 'Invalid request body'))
    return
  }
  const event = parsed.data
  if (!dateRangeValid(event.starts_at, event.ends_at)) {
    next(httpError(400, 'ends_at must be after starts_at'))
    return
  }
  if (!locationExists(event.location_id)) {
    next(httpError(400, 'Location not found'))
    return
  }
  try {
    const result = db.prepare(`
      INSERT INTO events (
        title, description, venue, location_id, starts_at, ends_at, category,
        organizer, registration_url, is_public, created_by
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      event.title,
      event.description ?? null,
      event.venue ?? null,
      event.location_id ?? null,
      event.starts_at,
      event.ends_at ?? null,
      event.category,
      event.organizer ?? null,
      event.registration_url ?? null,
      event.is_public ? 1 : 0,
      req.user.id,
    )
    const row = db.prepare(`${eventSelect} WHERE e.id = ?`).get(req.user.id, result.lastInsertRowid)
    res.status(201).json(toEvent(row))
  } catch (error) {
    next(error)
  }
}

export function updateEvent(req, res, next) {
  const id = validId(req.params.id)
  const parsed = eventUpdateSchema.safeParse(req.body)
  if (!parsed.success) {
    next(httpError(400, parsed.error.issues[0]?.message || 'Invalid request body'))
    return
  }
  if (!id) {
    next(httpError(404, 'Event not found'))
    return
  }
  const current = db.prepare('SELECT * FROM events WHERE id = ? AND is_active = 1').get(id)
  if (!current) {
    next(httpError(404, 'Event not found'))
    return
  }
  if (req.user.role !== 'admin' && current.created_by !== req.user.id) {
    next(httpError(403, 'You can only edit your own events'))
    return
  }
  const event = parsed.data
  const startsAt = event.starts_at ?? current.starts_at
  const endsAt = Object.hasOwn(event, 'ends_at') ? event.ends_at : current.ends_at
  if (!dateRangeValid(startsAt, endsAt)) {
    next(httpError(400, 'ends_at must be after starts_at'))
    return
  }
  if (Object.hasOwn(event, 'location_id') && !locationExists(event.location_id)) {
    next(httpError(400, 'Location not found'))
    return
  }

  const columns = {
    title: 'title', description: 'description', venue: 'venue', location_id: 'location_id',
    starts_at: 'starts_at', ends_at: 'ends_at', category: 'category', organizer: 'organizer',
    registration_url: 'registration_url', is_public: 'is_public', status: 'status',
  }
  const entries = Object.entries(event).map(([key, value]) => [key, key === 'is_public' ? Number(value) : value])
  const assignments = entries.map(([key]) => `${columns[key]} = ?`)
  const values = entries.map(([, value]) => value)
  assignments.push('updated_at = CURRENT_TIMESTAMP')
  values.push(id)
  try {
    db.prepare(`UPDATE events SET ${assignments.join(', ')} WHERE id = ? AND is_active = 1`).run(...values)
    const row = db.prepare(`${eventSelect} WHERE e.id = ?`).get(req.user.id, id)
    res.json(toEvent(row))
  } catch (error) {
    next(error)
  }
}

export function deleteEvent(req, res, next) {
  const id = validId(req.params.id)
  const current = id && db.prepare('SELECT created_by FROM events WHERE id = ? AND is_active = 1').get(id)
  if (!current) {
    next(httpError(404, 'Event not found'))
    return
  }
  if (req.user.role !== 'admin' && current.created_by !== req.user.id) {
    next(httpError(403, 'You can only delete your own events'))
    return
  }
  db.prepare('UPDATE events SET is_active = 0, updated_at = CURRENT_TIMESTAMP WHERE id = ?').run(id)
  res.json({ status: 'ok' })
}

export function addEventBookmark(req, res, next) {
  const id = validId(req.params.id)
  if (!id || !db.prepare('SELECT 1 FROM events WHERE id = ? AND is_active = 1').get(id)) {
    next(httpError(404, 'Event not found'))
    return
  }
  db.prepare('INSERT OR IGNORE INTO event_bookmarks (user_id, event_id) VALUES (?, ?)').run(req.user.id, id)
  res.json({ status: 'ok', is_bookmarked: true })
}

export function removeEventBookmark(req, res, next) {
  const id = validId(req.params.id)
  if (!id || !db.prepare('SELECT 1 FROM events WHERE id = ? AND is_active = 1').get(id)) {
    next(httpError(404, 'Event not found'))
    return
  }
  db.prepare('DELETE FROM event_bookmarks WHERE user_id = ? AND event_id = ?').run(req.user.id, id)
  res.json({ status: 'ok', is_bookmarked: false })
}
