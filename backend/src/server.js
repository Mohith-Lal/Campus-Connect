import 'dotenv/config'
import process from 'node:process'
import app from './app.js'

const port = Number(process.env.PORT) || 5000

app.listen(port, () => {
  console.log(`Campus Connect API listening on port ${port}`)
})
