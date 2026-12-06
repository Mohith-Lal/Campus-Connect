import 'dotenv/config'
import process from 'node:process'
import app from './app.js'
import db, { resolvedDatabasePath } from './config/db.js'
import { validateRoomLocationMappings } from './config/roomLocations.js'
import { warnIfSeededDefaultPasswordsRemain } from './services/defaultPasswordSafety.js'

const port = Number(process.env.PORT) || 5000

validateRoomLocationMappings(db)
if (process.env.NODE_ENV === 'production') {
  void warnIfSeededDefaultPasswordsRemain(db).catch(() => {
    console.warn('SECURITY WARNING: Could not check whether seeded default passwords remain.')
  })
}

app.listen(port, () => {
  console.log(`Campus Connect API listening on port ${port}`)
  console.log(`SQLite database: ${resolvedDatabasePath}`)
})
