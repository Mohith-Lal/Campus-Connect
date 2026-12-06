export const VISITOR_PAGES = Object.freeze(['Home', 'Campus Map', 'Events', 'Assistant'])
export const VISITOR_MESSAGE_LIMIT = 300
export const VISITOR_RATE_LIMIT_MESSAGE = 'The visitor assistant is busy or the limit was reached. Please try again later, or log in for full access.'

export function isVisitorPage(page) {
  return VISITOR_PAGES.includes(page)
}

export function buildVisitorHistory(entries) {
  return entries
    .filter((entry) =>
      entry &&
      !entry.error &&
      !entry.isError &&
      ['user', 'assistant'].includes(entry.role) &&
      typeof entry.content === 'string',
    )
    .slice(-4)
    .map(({ role, content }) => ({ role, content: content.slice(0, 500) }))
}

export function limitVisitorMessage(value) {
  return String(value).slice(0, VISITOR_MESSAGE_LIMIT)
}

export function isVisitorAssistantRateLimit(error) {
  const message = typeof error === 'string' ? error : error?.message || ''
  return Number(error?.status) === 429 || /visitor assistant limit/i.test(message)
}

export function visitorAssistantErrorMessage(error) {
  const message = typeof error === 'string' ? error : error?.message || ''
  if (isVisitorAssistantRateLimit(error)) return VISITOR_RATE_LIMIT_MESSAGE
  if (Number(error?.status) === 503 || /AI assistant is not configured|temporarily unavailable/i.test(message)) {
    return "The visitor assistant isn't available right now. Please try again later."
  }
  if (error instanceof TypeError || /failed to fetch|network error|fetch failed/i.test(message)) {
    return "Couldn't reach the server."
  }
  return message || 'Something went wrong. Please try again.'
}
