import { readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const calendarPath = resolve(dirname(fileURLToPath(import.meta.url)), '../../data/academicCalendar.json')
const calendar = JSON.parse(readFileSync(calendarPath, 'utf8'))

function dateInIndia(now) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(now)
  const values = Object.fromEntries(parts.map(({ type, value }) => [type, value]))
  return `${values.year}-${values.month}-${values.day}`
}

function calendarDayNumber(date) {
  const [year, month, day] = date.split('-').map(Number)
  return Date.UTC(year, month - 1, day) / 86_400_000
}

export function getAcademicCalendar({
  query = '',
  from,
  to,
  upcomingOnly = false,
  limit = 8,
  now = new Date(),
} = {}) {
  const today = dateInIndia(now)
  const keyword = query.trim().toLowerCase()
  const events = calendar.events
    .map((event) => {
      const status = event.end < today ? 'past' : event.start > today ? 'upcoming' : 'ongoing'
      return {
        ...event,
        status,
        daysUntilStart: calendarDayNumber(event.start) - calendarDayNumber(today),
      }
    })
    .filter((event) => !keyword || `${event.title} ${event.category}`.toLowerCase().includes(keyword))
    .filter((event) => !from || event.end >= from)
    .filter((event) => !to || event.start <= to)
    .filter((event) => !upcomingOnly || event.status === 'upcoming')
    .sort((left, right) => left.start.localeCompare(right.start) || left.title.localeCompare(right.title))
    .slice(0, limit)

  return {
    semester: calendar.semester,
    note: calendar.note,
    events,
  }
}

export const academicCalendarEvents = calendar.events
