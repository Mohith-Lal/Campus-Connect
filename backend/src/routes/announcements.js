import { Router } from 'express'
import {
  createAnnouncement,
  deleteAnnouncement,
  getAnnouncement,
  listAnnouncements,
  updateAnnouncement,
} from '../controllers/announcementsController.js'
import { requireAuth, requireRole } from '../middleware/requireAuth.js'
import { validateBody } from '../middleware/validateBody.js'
import {
  announcementCreateSchema,
  announcementUpdateSchema,
} from '../validators/contentSchemas.js'

const announcementsRouter = Router()

announcementsRouter.use(requireAuth)
announcementsRouter.get('/', listAnnouncements)
announcementsRouter.get('/:id', getAnnouncement)
announcementsRouter.post('/', requireRole('faculty', 'admin'), validateBody(announcementCreateSchema), createAnnouncement)
announcementsRouter.put('/:id', requireRole('faculty', 'admin'), validateBody(announcementUpdateSchema), updateAnnouncement)
announcementsRouter.delete('/:id', requireRole('faculty', 'admin'), deleteAnnouncement)

export default announcementsRouter
