import { Router } from 'express'
import {
  createFacultyMember,
  deleteFacultyMember,
  getFacultyMember,
  listFaculty,
  updateFacultyMember,
} from '../controllers/facultyController.js'
import { requireAuth, requireRole } from '../middleware/requireAuth.js'
import { validateBody } from '../middleware/validateBody.js'
import {
  createFacultySchema,
  updateFacultySchema,
} from '../validators/facultySchemas.js'

const facultyRouter = Router()

facultyRouter.use(requireAuth)
facultyRouter.get('/', listFaculty)
facultyRouter.get('/:id', getFacultyMember)
facultyRouter.post('/', requireRole('admin'), validateBody(createFacultySchema), createFacultyMember)
facultyRouter.put('/:id', requireRole('admin'), validateBody(updateFacultySchema), updateFacultyMember)
facultyRouter.delete('/:id', requireRole('admin'), deleteFacultyMember)

export default facultyRouter
