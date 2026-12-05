import { Router } from 'express'
import {
  changePassword,
  getCurrentUser,
  login,
} from '../controllers/authController.js'
import { loginRateLimit } from '../middleware/loginRateLimit.js'
import { requireAuth } from '../middleware/requireAuth.js'
import { validateBody } from '../middleware/validateBody.js'
import { changePasswordSchema, loginSchema } from '../validators/authSchemas.js'

const authRouter = Router()

authRouter.post('/login', loginRateLimit, validateBody(loginSchema), login)
authRouter.get('/me', requireAuth, getCurrentUser)
authRouter.post(
  '/change-password',
  requireAuth,
  validateBody(changePasswordSchema),
  changePassword,
)

export default authRouter
