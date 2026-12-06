import db from '../config/db.js'

export const publicEventFields = [
  'id', 'title', 'description', 'venue', 'location_id', 'starts_at', 'ends_at',
  'category', 'organizer', 'registration_url', 'status',
]

export function listPublicEvents({ limit = 10, now = new Date() } = {}) {
  const fields = publicEventFields.join(', ')
  return db.prepare(`
    SELECT ${fields} FROM events
    WHERE is_public = 1
      AND is_active = 1
      AND status IN ('scheduled', 'cancelled')
      AND datetime(COALESCE(ends_at, starts_at)) >= datetime(?)
    ORDER BY datetime(starts_at) ASC, id ASC
    LIMIT ?
  `).all(now.toISOString(), limit)
}
