import { Router } from 'express'
import { getPublicEvents } from '../controllers/publicEventsController.js'

const publicEventsRouter = Router()
publicEventsRouter.get('/events', getPublicEvents)

export default publicEventsRouter
