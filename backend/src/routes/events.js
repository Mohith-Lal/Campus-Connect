import { Router } from 'express'
import {
  addEventBookmark,
  createEvent,
  deleteEvent,
  getEvent,
  listBookmarkedEvents,
  listEvents,
  removeEventBookmark,
  updateEvent,
} from '../controllers/eventsController.js'
import { requireAuth, requireRole } from '../middleware/requireAuth.js'
import { validateBody } from '../middleware/validateBody.js'
import { eventCreateSchema, eventUpdateSchema } from '../validators/contentSchemas.js'

const eventsRouter = Router()

eventsRouter.use(requireAuth)
eventsRouter.get('/bookmarks', listBookmarkedEvents)
eventsRouter.get('/', listEvents)
eventsRouter.get('/:id', getEvent)
eventsRouter.post('/:id/bookmark', addEventBookmark)
eventsRouter.delete('/:id/bookmark', removeEventBookmark)
eventsRouter.post('/', requireRole('faculty', 'admin'), validateBody(eventCreateSchema), createEvent)
eventsRouter.put('/:id', requireRole('faculty', 'admin'), validateBody(eventUpdateSchema), updateEvent)
eventsRouter.delete('/:id', requireRole('faculty', 'admin'), deleteEvent)

export default eventsRouter
