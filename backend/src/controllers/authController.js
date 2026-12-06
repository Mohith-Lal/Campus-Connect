import bcrypt from 'bcryptjs'
import jwt from 'jsonwebtoken'
import db from '../config/db.js'
import { getJwtSecret } from '../config/auth.js'
import { httpError } from '../utils/httpError.js'

const INVALID_LOGIN_MESSAGE = 'Invalid email or password'

function toPublicUser(user) {
  return {
    id: user.id,
    email: user.email,
    name: user.name,
    role: user.role,
    roll_no: user.roll_no,
  }
}

export async function login(req, res, next) {
  const email = req.body.email.toLowerCase()
  const user = db.prepare(`
    SELECT id, email, name, role, roll_no, password_hash, is_active
    FROM users
    WHERE email = ? COLLATE NOCASE
  `).get(email)
  const passwordMatches = user
    ? await bcrypt.compare(req.body.password, user.password_hash)
    : false

  if (!user || !user.is_active || !passwordMatches) {
    next(httpError(401, INVALID_LOGIN_MESSAGE))
    return
  }

  const token = jwt.sign({}, getJwtSecret(), {
    subject: String(user.id),
    expiresIn: '7d',
  })

  res.json({ token, user: toPublicUser(user) })
}

export function getCurrentUser(req, res) {
  res.json(req.user)
}

export async function changePassword(req, res, next) {
  const user = db.prepare(`
    SELECT password_hash
    FROM users
    WHERE id = ? AND is_active = 1
  `).get(req.user.id)

  const passwordMatches = user
    ? await bcrypt.compare(req.body.currentPassword, user.password_hash)
    : false
  if (!passwordMatches) {
    next(httpError(400, 'Current password is incorrect'))
    return
  }

  const passwordHash = await bcrypt.hash(req.body.newPassword, 10)
  db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(
    passwordHash,
    req.user.id,
  )
  res.json({ status: 'ok' })
}
