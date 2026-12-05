import db from './db.js'

// EDIT ME: map each room to a map location id
export const roomLocationMap = {
  'BSN-CR-101': 'b-s-narayan-block',
  '307': null,
  'Lab Block, 6th Floor (Staff Room)': null,
}

export function resolveRoomLocation(roomLabel) {
  if (typeof roomLabel !== 'string') return null
  const normalizedRoom = roomLabel.trim().toLocaleLowerCase('en')
  const entry = Object.entries(roomLocationMap).find(
    ([label]) => label.toLocaleLowerCase('en') === normalizedRoom,
  )
  return entry?.[1] ?? null
}

export function validateRoomLocationMappings(database = db, logger = console) {
  const locationExists = database.prepare(
    'SELECT 1 FROM campus_locations WHERE id = ?',
  )
  const missingIds = [...new Set(Object.values(roomLocationMap).filter(Boolean))]
    .filter((locationId) => !locationExists.get(locationId))

  for (const locationId of missingIds) {
    logger.warn(`Room location mapping references unknown campus location: ${locationId}`)
  }

  return missingIds
}
