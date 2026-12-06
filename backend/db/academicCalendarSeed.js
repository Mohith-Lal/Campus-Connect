import { readFileSync } from 'node:fs'
import db from '../src/config/db.js'

const calendar = JSON.parse(readFileSync(new URL('../data/academicCalendar.json', import.meta.url), 'utf8'))
export const academicCalendarHolidays = calendar.events
  .filter((event) => event.category === 'holiday' && event.start === event.end)
  .map(({ start, title }) => ({ local_date: start, name: title }))

const insertHolidayIfMissing = db.prepare(`
  INSERT OR IGNORE INTO calendar_holidays (local_date, name, is_active, created_by)
  VALUES (?, ?, 1, NULL)
`)

export function seedAcademicCalendarHolidays() {
  const insertSeededRows = db.transaction(() => {
    for (const holiday of academicCalendarHolidays) {
      insertHolidayIfMissing.run(holiday.local_date, holiday.name)
    }
  })
  insertSeededRows()
}
