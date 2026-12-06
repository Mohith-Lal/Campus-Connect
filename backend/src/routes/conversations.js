import { Router } from 'express'
import {
  createConversation,
  listConversations,
  markConversationRead,
} from '../controllers/messagesController.js'
import { requireAuth } from '../middleware/requireAuth.js'
import { validateBody } from '../middleware/validateBody.js'
import {
  createConversationSchema,
  emptyMessageActionSchema,
} from '../validators/messageSchemas.js'

const conversationsRouter = Router()

conversationsRouter.use(requireAuth)
conversationsRouter.get('/', listConversations)
conversationsRouter.post('/', validateBody(createConversationSchema), createConversation)
conversationsRouter.put('/:id/read', validateBody(emptyMessageActionSchema), markConversationRead)

export default conversationsRouter
