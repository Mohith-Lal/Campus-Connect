import db from '../config/db.js'
import { httpError } from '../utils/httpError.js'

function toLocation(row) {
  return {
    id: row.id,
    name: row.name,
    position:
      row.latitude === null || row.longitude === null
        ? null
        : [row.latitude, row.longitude],
    category: row.category,
    description: row.description,
    facilities: JSON.parse(row.facilities),
  }
}

export function listLocations(req, res) {
  const conditions = ['is_active = 1']
  const parameters = []

  if (req.query.category) {
    conditions.push('category = ?')
    parameters.push(req.query.category)
  }

  if (req.query.q) {
    conditions.push(`(
      name LIKE ? COLLATE NOCASE OR
      category LIKE ? COLLATE NOCASE OR
      description LIKE ? COLLATE NOCASE
    )`)
    const query = `%${req.query.q}%`
    parameters.push(query, query, query)
  }

  const rows = db.prepare(`
    SELECT id, name, category, description, latitude, longitude, facilities
    FROM campus_locations
    WHERE ${conditions.join(' AND ')}
    ORDER BY name COLLATE NOCASE
  `).all(...parameters)

  res.json(rows.map(toLocation))
}

export function listLocationCategories(req, res) {
  void req
  const rows = db.prepare(`
    SELECT DISTINCT category
    FROM campus_locations
    WHERE is_active = 1
    ORDER BY category COLLATE NOCASE
  `).all()

  res.json(rows.map(({ category }) => category))
}

export function getLocation(req, res, next) {
  const row = db.prepare(`
    SELECT id, name, category, description, latitude, longitude, facilities
    FROM campus_locations
    WHERE id = ? AND is_active = 1
  `).get(req.params.id)

  if (!row) {
    next(httpError(404, 'Location not found'))
    return
  }

  res.json(toLocation(row))
}

export function createLocation(req, res, next) {
  const { id, name, category, description, position, facilities } = req.body
  try {
    db.prepare(`
      INSERT INTO campus_locations (
        id, name, category, description, latitude, longitude, facilities, is_active
      ) VALUES (?, ?, ?, ?, ?, ?, ?, 1)
    `).run(
      id,
      name,
      category,
      description ?? null,
      position?.[0] ?? null,
      position?.[1] ?? null,
      JSON.stringify(facilities ?? []),
    )
  } catch (error) {
    if (error.code === 'SQLITE_CONSTRAINT_PRIMARYKEY' || error.code === 'SQLITE_CONSTRAINT_UNIQUE') {
      next(httpError(409, 'A location with this id already exists'))
      return
    }
    next(error)
    return
  }

  const row = db.prepare(`
    SELECT id, name, category, description, latitude, longitude, facilities
    FROM campus_locations
    WHERE id = ? AND is_active = 1
  `).get(id)
  res.status(201).json(toLocation(row))
}

export function updateLocation(req, res, next) {
  const { name, category, description, position, facilities } = req.body
  const existing = db.prepare(`
    SELECT id
    FROM campus_locations
    WHERE id = ? AND is_active = 1
  `).get(req.params.id)
  if (!existing) {
    next(httpError(404, 'Location not found'))
    return
  }

  db.prepare(`
    UPDATE campus_locations
    SET name = ?, category = ?, description = ?, latitude = ?, longitude = ?, facilities = ?
    WHERE id = ? AND is_active = 1
  `).run(
    name,
    category,
    description,
    position?.[0] ?? null,
    position?.[1] ?? null,
    JSON.stringify(facilities),
    req.params.id,
  )

  const row = db.prepare(`
    SELECT id, name, category, description, latitude, longitude, facilities
    FROM campus_locations
    WHERE id = ? AND is_active = 1
  `).get(req.params.id)
  res.json(toLocation(row))
}

export function deleteLocation(req, res, next) {
  const result = db.prepare(`
    UPDATE campus_locations
    SET is_active = 0
    WHERE id = ? AND is_active = 1
  `).run(req.params.id)
  if (result.changes === 0) {
    next(httpError(404, 'Location not found'))
    return
  }
  res.json({ status: 'ok' })
}
