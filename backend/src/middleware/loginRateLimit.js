import { httpError } from '../utils/httpError.js'

const WINDOW_MS = 15 * 60 * 1000
const MAX_ATTEMPTS = 10
const attemptsByIp = new Map()

export function loginRateLimit(req, res, next) {
  const now = Date.now()
  for (const [ip, entry] of attemptsByIp) {
    if (entry.resetAt <= now) attemptsByIp.delete(ip)
  }

  const ip = req.ip || 'unknown'
  let entry = attemptsByIp.get(ip)
  if (!entry || entry.resetAt <= now) {
    entry = { attempts: 0, resetAt: now + WINDOW_MS }
    attemptsByIp.set(ip, entry)
  }

  if (entry.attempts >= MAX_ATTEMPTS) {
    next(httpError(429, 'Too many login attempts. Please try again later.'))
    return
  }

  entry.attempts += 1
  next()
}
