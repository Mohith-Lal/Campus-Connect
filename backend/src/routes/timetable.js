import { Router } from 'express'
import db from '../config/db.js'
import { requireAuth } from '../middleware/requireAuth.js'
import { httpError } from '../utils/httpError.js'

const timetableRouter = Router()
const findFaculty = db.prepare('SELECT id FROM faculty WHERE id = ? AND is_active = 1')
const listEntries = db.prepare(`
  SELECT day_of_week, start_time, end_time, subject, room
  FROM timetable_entries
  WHERE faculty_id = ?
  ORDER BY day_of_week, start_time
`)

timetableRouter.use(requireAuth)
timetableRouter.get('/:facultyId', (req, res, next) => {
  const facultyId = Number(req.params.facultyId)
  if (!Number.isInteger(facultyId) || facultyId < 1 || !findFaculty.get(facultyId)) {
    next(httpError(404, 'Faculty member not found'))
    return
  }
  res.json(listEntries.all(facultyId))
})

export default timetableRouter
