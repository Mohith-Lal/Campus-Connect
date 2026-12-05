import db from '../config/db.js'

const TIME_ZONE = 'Asia/Kolkata'
const WEEKDAY_NUMBERS = {
  Mon: 1,
  Tue: 2,
  Wed: 3,
  Thu: 4,
  Fri: 5,
  Sat: 6,
  Sun: 7,
}

const getFaculty = db.prepare(`
  SELECT id, name
  FROM faculty
  WHERE id = ? AND is_active = 1
`)

const getAllFaculty = db.prepare(`
  SELECT id, name
  FROM faculty
  WHERE is_active = 1
  ORDER BY name COLLATE NOCASE
`)

const getTimetable = db.prepare(`
  SELECT subject, day_of_week, start_time, end_time, room
  FROM timetable_entries
  WHERE faculty_id = ?
  ORDER BY day_of_week, start_time
`)

const getActiveOverride = db.prepare(`
  SELECT status, reason, ends_at
  FROM availability_overrides
  WHERE faculty_id = ? AND is_active = 1 AND starts_at <= ? AND ends_at > ?
  ORDER BY starts_at DESC
  LIMIT 1
`)

const getHoliday = db.prepare(`
  SELECT name
  FROM calendar_holidays
  WHERE local_date = ? AND is_active = 1
`)

function getZonedParts(date) {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: TIME_ZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    weekday: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(date)
  const values = Object.fromEntries(parts.map(({ type, value }) => [type, value]))

  return {
    date: `${values.year}-${values.month}-${values.day}`,
    dayOfWeek: WEEKDAY_NUMBERS[values.weekday],
    weekday: values.weekday,
    time: `${values.hour}:${values.minute}`,
  }
}

function addDays(localDate, days) {
  const date = new Date(`${localDate}T00:00:00.000Z`)
  date.setUTCDate(date.getUTCDate() + days)
  return date.toISOString().slice(0, 10)
}

function getNextClass(entries, current) {
  for (let offset = 0; offset <= 7; offset += 1) {
    const date = addDays(current.date, offset)
    const dayOfWeek = new Date(`${date}T00:00:00.000Z`).getUTCDay() || 7
    const next = entries.find((entry) =>
      entry.day_of_week === dayOfWeek &&
      (offset > 0 || entry.start_time > current.time),
    )
    if (next) {
      return {
        date,
        day: next.day_of_week,
        subject: next.subject,
        start_time: next.start_time,
        end_time: next.end_time,
        room: next.room,
      }
    }
  }
  return null
}

function makeResult(faculty, status, reason, nextClass, details = {}) {
  return {
    faculty_id: faculty.id,
    name: faculty.name,
    status,
    reason,
    until: null,
    subject: null,
    room: null,
    nextClass,
    ...details,
  }
}

function evaluateFaculty(faculty, now) {
  const entries = getTimetable.all(faculty.id)
  if (entries.length === 0) {
    return makeResult(faculty, 'unknown', 'No timetable available', null)
  }

  const current = getZonedParts(now)
  const nextClass = getNextClass(entries, current)
  const override = getActiveOverride.get(faculty.id, now.toISOString(), now.toISOString())
  if (override) {
    return makeResult(
      faculty,
      override.status,
      override.reason || 'Availability override',
      nextClass,
      { until: override.ends_at },
    )
  }

  const holiday = getHoliday.get(current.date)
  if (holiday) {
    return makeResult(faculty, 'holiday', holiday.name, nextClass)
  }

  const activeClass = entries.find((entry) =>
    entry.day_of_week === current.dayOfWeek &&
    entry.start_time <= current.time &&
    entry.end_time > current.time,
  )
  if (activeClass) {
    return makeResult(faculty, 'in_class', null, nextClass, {
      until: activeClass.end_time,
      subject: activeClass.subject,
      room: activeClass.room,
    })
  }

  const outsideWeekday = current.dayOfWeek > 5
  const outsideHours = current.time < '08:30' || current.time >= '16:10'
  if (outsideWeekday || outsideHours) {
    return makeResult(faculty, 'off_hours', 'Outside college hours', nextClass)
  }

  return makeResult(faculty, 'available', null, nextClass)
}

export function getFacultyAvailability(facultyId, now = new Date()) {
  const faculty = getFaculty.get(facultyId)
  if (!faculty) {
    return {
      faculty_id: facultyId,
      status: 'unknown',
      reason: 'Faculty member not found',
      nextClass: null,
    }
  }
  return evaluateFaculty(faculty, now)
}

export function getAllFacultyAvailability(now = new Date()) {
  return getAllFaculty.all().map((faculty) => evaluateFaculty(faculty, now))
}
