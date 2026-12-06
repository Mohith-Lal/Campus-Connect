import process from 'node:process'
import {
  getAllFacultyAvailability,
  getEndOfLocalDay,
  getFacultyAvailability,
  getRunningClassEnd,
} from '../services/availabilityService.js'
import { httpError } from '../utils/httpError.js'
import { availabilityQuerySchema } from '../validators/availabilitySchemas.js'
import db from '../config/db.js'
import { z } from 'zod'

const overrideSchema = z.object({
  faculty_id: z.number().int().positive(),
  status: z.enum(['available', 'unavailable']),
  reason: z.string().max(120).optional().default(''),
  starts_at: z.string().datetime({ offset: true }).optional(),
  ends_at: z.string().datetime({ offset: true }).optional(),
  duration: z.union([
    z.enum(['class_end', 'rest_of_day']),
    z.number().int().min(5).max(480),
  ]).optional(),
  until: z.string().datetime({ offset: true }).optional(),
}).superRefine((value, context) => {
  const endFields = [value.ends_at, value.until].filter(Boolean)
  if (endFields.length > 1 || (value.duration !== undefined) === (endFields.length === 1)) {
    context.addIssue({
      code: 'custom',
      message: 'Provide exactly one of duration or ends_at',
      path: ['duration'],
    })
  }
})

const facultyOwner = db.prepare('SELECT user_id FROM faculty WHERE id = ? AND is_active = 1')
const deactivateOverrides = db.prepare('UPDATE availability_overrides SET is_active = 0 WHERE faculty_id = ? AND is_active = 1')
const createOverride = db.prepare(`
  INSERT INTO availability_overrides (faculty_id, starts_at, ends_at, status, reason, created_by)
  VALUES (?, ?, ?, ?, ?, ?)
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
  const { faculty_id: facultyId, reason, starts_at: requestedStart, ends_at: requestedEnd, duration, until } = parsed.data
  if (!canManageFaculty(req, facultyId)) {
    next(httpError(403, 'You do not have permission to update this availability'))
    return
  }

  let now
  let end
  try {
    now = getRequestedNow(req)
    if (duration === 'class_end') {
      end = getRunningClassEnd(facultyId, now)
      if (!end) {
        next(httpError(400, 'No class is currently running for this faculty member'))
        return
      }
    } else if (duration === 'rest_of_day') {
      end = getEndOfLocalDay(now)
    } else if (typeof duration === 'number') {
      end = new Date(now.getTime() + duration * 60 * 1000)
    } else {
      end = new Date(requestedEnd || until)
    }
  } catch (error) {
    next(error)
    return
  }

  const start = requestedStart ? new Date(requestedStart) : now
  if (end <= now) {
    next(httpError(400, 'Override end time must be in the future'))
    return
  }
  if (start >= end) {
    next(httpError(400, 'Override start time must be before its end time'))
    return
  }

  const startsAt = start.toISOString()
  const endsAt = end.toISOString()
  const normalizedReason = reason.trim()
  const transaction = db.transaction(() => {
    deactivateOverrides.run(facultyId)
    const result = createOverride.run(
      facultyId,
      startsAt,
      endsAt,
      parsed.data.status,
      normalizedReason,
      req.user.id,
    )
    return Number(result.lastInsertRowid)
  })
  try {
    const id = transaction()
    res.status(201).json({
      id,
      status: parsed.data.status,
      reason: normalizedReason,
      starts_at: startsAt,
      ends_at: endsAt,
      until: endsAt,
    })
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
