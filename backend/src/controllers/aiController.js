import process from 'node:process'
import { httpError } from '../utils/httpError.js'
import { chatWithAssistant } from '../services/aiService.js'

const WINDOW_MS = 60_000
const MAX_REQUESTS = 10
const requestWindows = new Map()

function consumeLimit(userId, now = Date.now()) {
  const current = requestWindows.get(userId)
  if (!current || now - current.startedAt >= WINDOW_MS) {
    requestWindows.set(userId, { startedAt: now, count: 1 })
    return true
  }
  if (current.count >= MAX_REQUESTS) return false
  current.count += 1
  return true
}

export async function postChat(req, res, next) {
  if (!process.env.GROQ_API_KEY) {
    next(httpError(503, 'AI assistant is not configured'))
    return
  }
  if (!consumeLimit(req.user.id)) {
    next(httpError(429, 'Too many assistant requests. Please try again shortly.'))
    return
  }

  const now = process.env.NODE_ENV !== 'production' && req.body.at
    ? new Date(req.body.at)
    : new Date()
  try {
    const result = await chatWithAssistant({
      message: req.body.message,
      history: req.body.history,
      now,
    })
    res.json(result)
  } catch (error) {
    next(error)
  }
}

export function resetAiRateLimitForTests() {
  requestWindows.clear()
}
