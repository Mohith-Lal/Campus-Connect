import process from 'node:process'
import { getAllFacultyAvailability, getFacultyAvailability } from '../services/availabilityService.js'
import { httpError } from '../utils/httpError.js'
import { availabilityQuerySchema } from '../validators/availabilitySchemas.js'
import db from '../config/db.js'
import { z } from 'zod'

const overrideSchema = z.object({
  faculty_id: z.number().int().positive(),
  status: z.literal('unavailable'),
  reason: z.string().max(120).optional().default(''),
  until: z.string().datetime({ offset: true }),
})

const facultyOwner = db.prepare('SELECT user_id FROM faculty WHERE id = ? AND is_active = 1')
const deactivateOverrides = db.prepare('UPDATE availability_overrides SET is_active = 0 WHERE faculty_id = ? AND is_active = 1')
const createOverride = db.prepare(`
  INSERT INTO availability_overrides (faculty_id, starts_at, ends_at, status, reason, created_by)
  VALUES (?, ?, ?, 'unavailable', ?, ?)
`)
const clearOverrides = db.prepare('UPDATE availability_overrides SET is_active = 0 WHERE faculty_id = ? AND is_active = 1')

function canManageFaculty(req, facultyId) {
  const faculty = facultyOwner.get(facultyId)
  return faculty && (req.user.role === 'admin' || faculty.user_id === req.user.id)
}

export function setFacultyAvailabilityOverride(req, res, next) {
  const parsed = overrideSchema.safeParse(req.body)
  if (!parsed.success) {
    next(httpError(400, parsed.error.issues[0]?.message || 'Invalid override'))
    return
  }
  const { faculty_id: facultyId, reason, until } = parsed.data
  if (!canManageFaculty(req, facultyId)) {
    next(httpError(403, 'You do not have permission to update this availability'))
    return
  }
  const end = new Date(until)
  if (end <= new Date()) {
    next(httpError(400, 'Until must be in the future'))
    return
  }
  const now = new Date().toISOString()
  const transaction = db.transaction(() => {
    deactivateOverrides.run(facultyId)
    createOverride.run(facultyId, now, end.toISOString(), reason.trim(), req.user.id)
  })
  try {
    transaction()
    res.status(201).json({ status: 'unavailable', reason: reason.trim(), until: end.toISOString() })
  } catch (error) {
    next(error)
  }
}

export function clearFacultyAvailabilityOverride(req, res, next) {
  const facultyId = Number(req.params.id)
  if (!Number.isInteger(facultyId) || facultyId < 1 || !facultyOwner.get(facultyId)) {
    next(httpError(404, 'Faculty member not found'))
    return
  }
  if (!canManageFaculty(req, facultyId)) {
    next(httpError(403, 'You do not have permission to update this availability'))
    return
  }
  clearOverrides.run(facultyId)
  res.json({ status: 'ok' })
}

function getRequestedNow(req) {
  const result = availabilityQuerySchema.safeParse(req.query)
  if (!result.success) {
    throw httpError(400, result.error.issues[0]?.message || 'Invalid at query parameter')
  }

  if (process.env.NODE_ENV !== 'production' && result.data.at) {
    return new Date(result.data.at)
  }
  return new Date()
}

export function listFacultyAvailability(req, res, next) {
  try {
    res.json(getAllFacultyAvailability(getRequestedNow(req)))
  } catch (error) {
    next(error)
  }
}

export function getFacultyMemberAvailability(req, res, next) {
  const facultyId = Number(req.params.id)
  if (!Number.isInteger(facultyId) || facultyId < 1) {
    next(httpError(404, 'Faculty member not found'))
    return
  }

  try {
    res.json(getFacultyAvailability(facultyId, getRequestedNow(req)))
  } catch (error) {
    next(error)
  }
}
