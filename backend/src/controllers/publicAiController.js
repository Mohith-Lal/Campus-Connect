import process from 'node:process'
import { httpError } from '../utils/httpError.js'
import { chatWithPublicAssistant } from '../services/aiService.js'
import visitorRateLimiter from '../services/visitorRateLimiter.js'

export async function postPublicChat(req, res, next) {
  if (!process.env.GROQ_API_KEY) {
    next(httpError(503, 'AI assistant is not configured'))
    return
  }

  const ip = req.ip || req.socket?.remoteAddress || 'unknown'
  const limit = visitorRateLimiter.consume(ip)
  if (!limit.allowed) {
    res.status(429).json({ error: 'Visitor assistant limit reached, please try again later or log in' })
    return
  }
  console.info(`Visitor assistant requests today: ${limit.count}`)

  try {
    const result = await chatWithPublicAssistant({
      message: req.body.message,
      history: req.body.history,
    })
    res.json(result)
  } catch (error) {
    next(error)
  }
}
