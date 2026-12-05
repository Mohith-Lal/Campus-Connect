const TIME_ZONE = 'Asia/Kolkata'

function parseDate(value) {
  if (value instanceof Date) return value
  if (typeof value !== 'string') return new Date(Number.NaN)
  const normalized = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(value)
    ? `${value.replace(' ', 'T')}Z`
    : value
  return new Date(normalized)
}

export function formatIndiaTime(value) {
  const date = parseDate(value)
  if (Number.isNaN(date.getTime())) return ''
  return new Intl.DateTimeFormat('en-IN', {
    timeZone: TIME_ZONE,
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  }).format(date)
}

export function formatIndiaEventDate(value) {
  const date = parseDate(value)
  if (Number.isNaN(date.getTime())) return { day: '', month: '' }
  const parts = new Intl.DateTimeFormat('en-IN', {
    timeZone: TIME_ZONE,
    day: '2-digit',
    month: 'short',
  }).formatToParts(date)
  const values = Object.fromEntries(parts.map(({ type, value: part }) => [type, part]))
  return { day: values.day, month: values.month.toUpperCase() }
}

export function relativeTimeInIndia(value, now = new Date()) {
  const date = parseDate(value)
  if (Number.isNaN(date.getTime())) return ''
  const indiaDay = (instant) => {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: TIME_ZONE,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).formatToParts(instant)
    const values = Object.fromEntries(parts.map(({ type, value: part }) => [type, part]))
    return Date.UTC(Number(values.year), Number(values.month) - 1, Number(values.day))
  }
  const calendarDayDelta = Math.round((indiaDay(date) - indiaDay(now)) / 86400000)
  const relative = new Intl.RelativeTimeFormat('en', { numeric: 'auto' })
  if (calendarDayDelta !== 0) return relative.format(calendarDayDelta, 'day')
  const delta = date.getTime() - now.getTime()
  const seconds = Math.round(Math.abs(delta) / 1000)
  const units = [
    ['year', 31536000],
    ['month', 2592000],
    ['week', 604800],
    ['day', 86400],
    ['hour', 3600],
    ['minute', 60],
  ]
  if (seconds < 45) return 'just now'
  const [, unitSeconds] = units.find(([, duration]) => seconds >= duration) || ['second', 1]
  const unitName = units.find(([, duration]) => duration === unitSeconds)?.[0] || 'second'
  const amount = Math.round(delta / unitSeconds)
  return relative.format(amount, unitName)
}

export function indiaDatetimeLocal(value) {
  const date = parseDate(value)
  if (Number.isNaN(date.getTime())) return ''
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: TIME_ZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(date)
  const values = Object.fromEntries(parts.map(({ type, value: part }) => [type, part]))
  return `${values.year}-${values.month}-${values.day}T${values.hour}:${values.minute}`
}

export function indiaLocalInputToIso(value) {
  return value ? `${value}:00+05:30` : null
}
