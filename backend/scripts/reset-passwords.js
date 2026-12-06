import { randomBytes } from 'node:crypto'
import { writeFileSync, unlinkSync } from 'node:fs'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import bcrypt from 'bcryptjs'
import db from '../src/config/db.js'

const backendRoot = resolve(fileURLToPath(new URL('..', import.meta.url)))
const date = new Date().toISOString().slice(0, 10)
const outputPath = resolve(backendRoot, `passwords-${date}.csv`)
const users = db.prepare('SELECT id, email, name, role FROM users ORDER BY id').all()

if (users.length === 0) {
  db.close()
  throw new Error('No user accounts exist. Run the seed first.')
}

const credentials = users.map((user) => ({
  ...user,
  password: randomBytes(24).toString('base64url'),
}))
const csvCell = (value) => `"${String(value).replaceAll('"', '""')}"`
const csv = [
  ['id', 'email', 'name', 'role', 'password'].map(csvCell).join(','),
  ...credentials.map((user) => [user.id, user.email, user.name, user.role, user.password].map(csvCell).join(',')),
].join('\n') + '\n'

let createdFile = false
try {
  writeFileSync(outputPath, csv, { encoding: 'utf8', flag: 'wx', mode: 0o600 })
  createdFile = true
  const transaction = db.transaction((rows) => {
    const update = db.prepare('UPDATE users SET password_hash = ? WHERE id = ?')
    for (const user of rows) update.run(bcrypt.hashSync(user.password, 10), user.id)
  })
  transaction(credentials)
  console.log(`Reset ${credentials.length} account password(s). Store this file securely: ${outputPath}`)
} catch (error) {
  if (createdFile) unlinkSync(outputPath)
  throw error
} finally {
  db.close()
}
