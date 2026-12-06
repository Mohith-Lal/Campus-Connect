import jwt from 'jsonwebtoken'
import db from '../config/db.js'
import { getJwtSecret } from '../config/auth.js'
import { httpError } from '../utils/httpError.js'

export function requireAuth(req, res, next) {
  const authorization = req.get('authorization') || ''
  const match = authorization.match(/^Bearer\s+(.+)$/i)
  if (!match) {
    next(httpError(401, 'Authentication required'))
    return
  }

  let payload
  try {
    payload = jwt.verify(match[1], getJwtSecret())
  } catch {
    next(httpError(401, 'Invalid or expired token'))
    return
  }

  const userId = Number(payload.sub)
  const user = Number.isInteger(userId)
    ? db.prepare(`
        SELECT id, email, name, role, roll_no, is_active
        FROM users
        WHERE id = ?
      `).get(userId)
    : null

  if (!user) {
    next(httpError(401, 'Invalid or expired token'))
    return
  }
  if (!user.is_active) {
    next(httpError(403, 'This account is inactive'))
    return
  }

  req.user = {
    id: user.id,
    email: user.email,
    name: user.name,
    role: user.role,
    roll_no: user.roll_no,
  }
  next()
}

export function requireRole(...roles) {
  return (req, res, next) => {
    if (!req.user || !roles.includes(req.user.role)) {
      next(httpError(403, 'You do not have permission to perform this action'))
      return
    }
    next()
  }
}
