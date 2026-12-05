import 'dotenv/config'
import process from 'node:process'
import app from './app.js'
import db from './config/db.js'
import { validateRoomLocationMappings } from './config/roomLocations.js'

const port = Number(process.env.PORT) || 5000

validateRoomLocationMappings(db)

app.listen(port, () => {
  console.log(`Campus Connect API listening on port ${port}`)
})
