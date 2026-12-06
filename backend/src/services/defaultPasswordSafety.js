import bcrypt from 'bcryptjs'
import { seededDefaultPasswords } from '../config/seedDefaults.js'

export async function countUsersWithSeededPasswords(database) {
  const users = database.prepare('SELECT role, password_hash FROM users').all()
  const comparisons = new Map()
  for (const user of users) {
    const defaultPassword = seededDefaultPasswords[user.role]
    if (!defaultPassword) continue
    const key = `${user.role}:${user.password_hash}`
    if (!comparisons.has(key)) {
      comparisons.set(key, bcrypt.compare(defaultPassword, user.password_hash))
    }
  }
  const defaultHashes = new Map()
  for (const [key, result] of comparisons) defaultHashes.set(key, await result)
  return users.filter((user) => {
    const key = `${user.role}:${user.password_hash}`
    return defaultHashes.get(key) === true
  }).length
}

export async function warnIfSeededDefaultPasswordsRemain(database, logger = console) {
  const count = await countUsersWithSeededPasswords(database)
  if (count > 0) {
    logger.warn(`SECURITY WARNING: ${count} account(s) still use a seeded default password. Run npm run reset-passwords and store the generated CSV securely.`)
  }
  return count
}
