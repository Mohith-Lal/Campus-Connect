import db from '../config/db.js'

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
  const rows = db.prepare(`
    SELECT DISTINCT category
    FROM campus_locations
    WHERE is_active = 1
    ORDER BY category COLLATE NOCASE
  `).all()

  res.json(rows.map(({ category }) => category))
}

export function getLocation(req, res) {
  const row = db.prepare(`
    SELECT id, name, category, description, latitude, longitude, facilities
    FROM campus_locations
    WHERE id = ? AND is_active = 1
  `).get(req.params.id)

  if (!row) {
    res.status(404).json({ error: 'Location not found' })
    return
  }

  res.json(toLocation(row))
}
