import { httpError } from '../utils/httpError.js'
import { publicEventQuerySchema } from '../validators/contentSchemas.js'
import { listPublicEvents } from '../services/publicEventsService.js'

export function getPublicEvents(req, res, next) {
  const parsed = publicEventQuerySchema.safeParse(req.query)
  if (!parsed.success) {
    next(httpError(400, parsed.error.issues[0]?.message || 'Invalid query parameters'))
    return
  }
  res.json(listPublicEvents(parsed.data))
}
