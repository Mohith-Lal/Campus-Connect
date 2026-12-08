import db from '../config/db.js'
import { resolveRoomLocation } from '../config/roomLocations.js'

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
  SELECT id, name, staff_room
  FROM faculty
  WHERE id = ? AND is_active = 1
`)

const getAllFaculty = db.prepare(`
  SELECT id, name, staff_room
  FROM faculty
  WHERE is_active = 1
  ORDER BY name COLLATE NOCASE
`)

const getTimetable = db.prepare(`
  SELECT subject, day_of_week, start_time, end_time, room, section, batch, session_type
  FROM timetable_entries
  WHERE faculty_id = ? AND verification_status = 'verified'
  ORDER BY day_of_week, start_time
`)
const hasUnverifiedTimetable = db.prepare("SELECT 1 FROM timetable_entries WHERE faculty_id=? AND verification_status!='verified' LIMIT 1")

const getActiveOverride = db.prepare(`
  SELECT ao.id, ao.status, ao.reason, ao.ends_at, u.name AS created_by_name
  FROM availability_overrides ao
  LEFT JOIN users u ON u.id = ao.created_by
  WHERE ao.faculty_id = ? AND ao.is_active = 1 AND ao.starts_at <= ? AND ao.ends_at > ?
  ORDER BY ao.starts_at DESC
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
  const result = {
    faculty_id: faculty.id,
    name: faculty.name,
    status,
    reason,
    until: null,
    subject: null,
    room: null,
    nextClass,
    source: 'timetable',
    ...details,
  }
  const destinationRoom = status === 'in_class' ? result.room : faculty.staff_room
  result.destination = destinationRoom
    ? {
        kind: status === 'in_class' ? 'class' : 'staff_room',
        label: status === 'in_class'
          ? `${result.subject || 'Class'} in ${destinationRoom}`
          : destinationRoom,
        room: destinationRoom,
        locationId: resolveRoomLocation(destinationRoom),
      }
    : null
  return result
}

function getNextFreePeriod(entries, current) {
  for (let offset=0; offset<7; offset+=1) {
    const day=((current.dayOfWeek-1+offset)%7)+1
    if(day>6) continue
    const classes=entries.filter(entry=>entry.day_of_week===day).sort((a,b)=>a.start_time.localeCompare(b.start_time))
    const minimum=offset===0?current.time:'08:30'
    for(const [open,close] of [['08:30','10:20'],['10:40','12:30'],['13:25','16:10']]){
      let start=minimum>open?minimum:open
      if(start>=close) continue
      for(const entry of classes){
        if(entry.end_time<=start||entry.start_time>=close) continue
        if(entry.start_time>start)return {day,date:addDays(current.date,offset),start_time:start,end_time:entry.start_time}
        if(entry.end_time>start)start=entry.end_time
      }
      if(start<close)return {day,date:addDays(current.date,offset),start_time:start,end_time:close}
    }
  }
  return null
}

function evaluateFaculty(faculty, now) {
  const entries = getTimetable.all(faculty.id)
  if (entries.length === 0) {
    const reason = hasUnverifiedTimetable.get(faculty.id) ? 'Timetable entries need administrator verification' : 'No timetable available'
    return makeResult(faculty, 'unknown', reason, null)
  }

  const current = getZonedParts(now)
  const nextClass = getNextClass(entries, current)
  const nextFreePeriod = getNextFreePeriod(entries, current)
  const override = getActiveOverride.get(faculty.id, now.toISOString(), now.toISOString())
  if (override) {
    return makeResult(
      faculty,
      override.status,
      override.reason || 'Availability override',
      nextClass,
      {
        until: override.ends_at,
        source: 'override',
        override: {
          id: override.id,
          status: override.status,
          reason: override.reason,
          ends_at: override.ends_at,
          created_by_name: override.created_by_name,
        },
      },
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
      section: activeClass.section,
      batch: activeClass.batch,
      session_type: activeClass.session_type,
      nextFreePeriod,
    })
  }

  const outsideWeekday = current.dayOfWeek > 5
  const outsideHours = current.time < '08:30' || current.time >= '16:10'
  if (outsideWeekday || outsideHours) {
    return makeResult(faculty, 'off_hours', 'Outside college hours', nextClass)
  }

  if ((current.time >= '10:20' && current.time < '10:40') || (current.time >= '12:30' && current.time < '13:25')) {
    return makeResult(faculty, 'available', `On break · ${current.time < '10:40' ? 'Tea break' : 'Lunch break'}`, nextClass, { nextFreePeriod, availability_state: 'on_break' })
  }

  return makeResult(faculty, 'available', 'Free according to timetable; this does not guarantee a meeting', nextClass, { nextFreePeriod })
}

export function getFacultyAvailability(facultyId, now = new Date()) {
  const faculty = getFaculty.get(facultyId)
  if (!faculty) {
    return {
      faculty_id: facultyId,
      status: 'unknown',
      reason: 'Faculty member not found',
      nextClass: null,
      destination: null,
      source: 'timetable',
    }
  }
  return evaluateFaculty(faculty, now)
}

export function getAllFacultyAvailability(now = new Date()) {
  return getAllFaculty.all().map((faculty) => evaluateFaculty(faculty, now))
}

export function getRunningClassEnd(facultyId, now) {
  const current = getZonedParts(now)
  const activeClass = getTimetable.all(facultyId).find((entry) =>
    entry.day_of_week === current.dayOfWeek &&
    entry.start_time <= current.time &&
    entry.end_time > current.time,
  )

  return activeClass
    ? new Date(`${current.date}T${activeClass.end_time}:00+05:30`)
    : null
}

export function getEndOfLocalDay(now) {
  const { date } = getZonedParts(now)
  return new Date(`${date}T23:59:00+05:30`)
}
