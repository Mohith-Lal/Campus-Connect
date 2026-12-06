export function apiErrorHandler(err, req, res, next) {
  void next
  const status = Number(err.status || err.statusCode)
  if (status >= 500 || !status) {
    console.error('Unhandled API error', {
      name: String(err.name || 'Error').slice(0, 80),
      code: typeof err.code === 'string' ? err.code.slice(0, 80) : undefined,
      status: Number.isInteger(status) ? status : 500,
    })
  }
  const safeStatus = status >= 400 && status < 600 ? status : 500
  const safeMessage = err.expose === true && typeof err.message === 'string'
    ? err.message
    : safeStatus === 404 ? 'Not found' : 'Something went wrong'
  res.status(safeStatus).json({ error: safeMessage })
}
