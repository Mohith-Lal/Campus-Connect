import process from 'node:process'
import cors from 'cors'
import express from 'express'
import helmet from 'helmet'
import './config/db.js'
import { getJwtSecret } from './config/auth.js'
import authRouter from './routes/auth.js'
import facultyRouter from './routes/faculty.js'
import locationsRouter from './routes/locations.js'
import timetableRouter from './routes/timetable.js'
import announcementsRouter from './routes/announcements.js'
import eventsRouter from './routes/events.js'
import conversationsRouter from './routes/conversations.js'
import messagesRouter from './routes/messages.js'
import aiRouter from './routes/ai.js'
import publicEventsRouter from './routes/publicEvents.js'
import facultyRequestsRouter from './routes/facultyRequests.js'
import { postPublicChat } from './controllers/publicAiController.js'
import { validateBody } from './middleware/validateBody.js'
import { publicAiChatSchema } from './validators/aiSchemas.js'
import { apiErrorHandler } from './middleware/apiErrorHandler.js'

getJwtSecret()

const app = express()
const clientOrigins = (process.env.CLIENT_ORIGIN || 'http://localhost:5173')
  .split(',')
  .map((origin) => origin.trim())
  .filter(Boolean)

app.use(helmet())
app.use(cors({
  origin(origin, callback) {
    callback(null, !origin || clientOrigins.includes(origin))
  },
}))
app.use((req, res, next) => {
  const startedAt = process.hrtime.bigint()
  res.on('finish', () => {
    const durationMs = Number(process.hrtime.bigint() - startedAt) / 1_000_000
    const safePath = req.originalUrl.split('?')[0].replace(/[\r\n]/g, '')
    console.info(`${req.method} ${safePath} ${res.statusCode} ${durationMs.toFixed(1)}ms`)
  })
  next()
})
app.use(express.json({ limit: '100kb' }))
app.set('trust proxy', process.env.TRUST_PROXY === 'true')

app.get('/api/health', (req, res) => {
  res.json({ status: 'ok' })
})

app.use('/api/auth', authRouter)
app.use('/api/public', publicEventsRouter)
app.post('/api/ai/public-chat', validateBody(publicAiChatSchema), postPublicChat)
app.use('/api/faculty', facultyRouter)
app.use('/api/timetable', timetableRouter)
app.use('/api/faculty-requests', facultyRequestsRouter)
app.use('/api/locations', locationsRouter)
app.use('/api/announcements', announcementsRouter)
app.use('/api/events', eventsRouter)
app.use('/api/conversations', conversationsRouter)
app.use('/api/messages', messagesRouter)
app.use('/api/ai', aiRouter)

app.use((req, res) => {
  res.status(404).json({ error: 'Not found' })
})

app.use(apiErrorHandler)

export default app
