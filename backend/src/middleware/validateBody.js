import { httpError } from '../utils/httpError.js'

export function validateBody(schema) {
  return (req, res, next) => {
    const result = schema.safeParse(req.body)
    if (!result.success) {
      next(httpError(400, result.error.issues[0]?.message || 'Invalid request body'))
      return
    }
    req.body = result.data
    next()
  }
}
