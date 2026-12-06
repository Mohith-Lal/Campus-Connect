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
import { postPublicChat } from './controllers/publicAiController.js'
import { validateBody } from './middleware/validateBody.js'
import { publicAiChatSchema } from './validators/aiSchemas.js'

getJwtSecret()

const app = express()
const clientOrigin = process.env.CLIENT_ORIGIN || 'http://localhost:5173'

app.use(helmet())
app.use(cors({ origin: clientOrigin }))
app.use(express.json())
app.set('trust proxy', process.env.TRUST_PROXY === 'true')

app.get('/api/health', (req, res) => {
  res.json({ status: 'ok' })
})

app.use('/api/auth', authRouter)
app.use('/api/public', publicEventsRouter)
app.post('/api/ai/public-chat', validateBody(publicAiChatSchema), postPublicChat)
app.use('/api/faculty', facultyRouter)
app.use('/api/timetable', timetableRouter)
app.use('/api/locations', locationsRouter)
app.use('/api/announcements', announcementsRouter)
app.use('/api/events', eventsRouter)
app.use('/api/conversations', conversationsRouter)
app.use('/api/messages', messagesRouter)
app.use('/api/ai', aiRouter)

app.use((req, res) => {
  res.status(404).json({ error: 'Not found' })
})

app.use((err, req, res, next) => {
  void next
  res.status(err.status || err.statusCode || 500).json({
    error: err.message || 'Internal server error',
  })
})

export default app
