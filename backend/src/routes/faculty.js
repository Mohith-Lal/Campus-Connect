import express, { Router } from 'express'
import {
  createFacultyMember,
  deleteFacultyMember,
  getFacultyMember,
  listFaculty,
  listLinkableFacultyAccounts,
  uploadFacultyPhoto,
  updateFacultyMember,
} from '../controllers/facultyController.js'
import {
  clearFacultyAvailabilityOverride,
  getFacultyMemberAvailability,
  listFacultyAvailability,
  setFacultyAvailabilityOverride,
} from '../controllers/availabilityController.js'
import { requireAuth, requireRole } from '../middleware/requireAuth.js'
import { validateBody } from '../middleware/validateBody.js'
import {
  createFacultySchema,
  updateFacultySchema,
} from '../validators/facultySchemas.js'

const facultyRouter = Router()

facultyRouter.use(requireAuth)
facultyRouter.post('/availability/override', setFacultyAvailabilityOverride)
facultyRouter.get('/availability', listFacultyAvailability)
facultyRouter.get('/linkable-accounts', requireRole('admin'), listLinkableFacultyAccounts)
facultyRouter.put('/:id/photo', requireRole('admin'), express.raw({ type: ['image/jpeg', 'image/png', 'image/webp'], limit: '3mb' }), uploadFacultyPhoto)
facultyRouter.delete('/:id/availability/override', clearFacultyAvailabilityOverride)
facultyRouter.get('/:id/availability', getFacultyMemberAvailability)
facultyRouter.get('/', listFaculty)
facultyRouter.get('/:id', getFacultyMember)
facultyRouter.post('/', requireRole('admin'), validateBody(createFacultySchema), createFacultyMember)
facultyRouter.put('/:id', requireRole('admin'), validateBody(updateFacultySchema), updateFacultyMember)
facultyRouter.delete('/:id', requireRole('admin'), deleteFacultyMember)

export default facultyRouter
