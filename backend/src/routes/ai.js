import { Router } from 'express'
import { postChat } from '../controllers/aiController.js'
import { requireAuth } from '../middleware/requireAuth.js'
import { validateBody } from '../middleware/validateBody.js'
import { aiChatSchema } from '../validators/aiSchemas.js'

const aiRouter = Router()
aiRouter.use(requireAuth)
aiRouter.post('/chat', validateBody(aiChatSchema), postChat)

export default aiRouter
