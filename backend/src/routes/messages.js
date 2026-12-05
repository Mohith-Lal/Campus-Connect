import { Router } from 'express'
import {
  getUnreadMessageCount,
  listMessages,
  markMessageRead,
  sendMessage,
} from '../controllers/messagesController.js'
import { requireAuth } from '../middleware/requireAuth.js'
import { validateBody } from '../middleware/validateBody.js'
import {
  emptyMessageActionSchema,
  sendMessageSchema,
} from '../validators/messageSchemas.js'

const messagesRouter = Router()

messagesRouter.use(requireAuth)
messagesRouter.get('/unread-count', getUnreadMessageCount)
messagesRouter.get('/:conversationId', listMessages)
messagesRouter.post('/', validateBody(sendMessageSchema), sendMessage)
messagesRouter.put('/:id/read', validateBody(emptyMessageActionSchema), markMessageRead)

export default messagesRouter
