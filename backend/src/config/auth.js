import process from 'node:process'

export const JWT_SECRET_PLACEHOLDER = 'replace-with-a-long-random-secret'

export function getJwtSecret() {
  const secret = process.env.JWT_SECRET?.trim()
  if (!secret) {
    throw new Error('JWT_SECRET must be set before starting the backend.')
  }
  if (process.env.NODE_ENV === 'production' && secret === JWT_SECRET_PLACEHOLDER) {
    throw new Error('JWT_SECRET must be changed before starting in production.')
  }
  return secret
}
