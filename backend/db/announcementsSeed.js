import campusLocations from '../../src/data/campusLocations.js'
import db from '../src/config/db.js'

// SAMPLE DATA - replace with real announcements.
// seed_key upserts only these sample rows; app-created rows have NULL seed_key and are untouched.
const sampleAnnouncements = [
  {
    seed_key: 'sample-announcement-assignment-reminder',
    title: 'Assignment submission reminder',
    body: 'Submit your current course assignments through the usual class channels before the deadlines listed by your instructors.',
    category: 'assignment',
    is_pinned: 0,
  },
  {
    seed_key: 'sample-announcement-assessment-notice',
    title: 'Internal assessment schedule',
    body: 'The internal assessment schedule will be shared by the departments. Check your class updates for the latest details.',
    category: 'exam',
    is_pinned: 0,
  },
  {
    seed_key: 'sample-announcement-class-update',
    title: 'Class update: room details',
    body: 'Check the timetable before heading to class in case a room assignment has changed.',
    category: 'class_update',
    is_pinned: 0,
  },
  {
    seed_key: 'sample-announcement-general-notice',
    title: 'Library study spaces',
    body: 'Please leave shared study spaces tidy and return borrowed materials to the service desk.',
    category: 'general',
    is_pinned: 0,
  },
  {
    seed_key: 'sample-announcement-pinned-notice',
    title: 'Campus portal information',
    body: 'Campus Connect brings campus notices, events, faculty information, and map locations together in one place.',
    category: 'academic',
    is_pinned: 1,
  },
]

const sampleEventDefinitions = [
  {
    seed_key: 'sample-event-workshop',
    title: 'Student project workshop',
    description: 'A practical workshop for planning and presenting student projects.',
    venue: 'Innovation Lab',
    category: 'workshop',
    organizer: 'Campus Connect',
    startsInDays: 1,
    startHour: 10,
    durationHours: 2,
    registration_url: 'https://example.com/workshop',
    linkLocation: true,
    is_public: true,
  },
  {
    seed_key: 'sample-event-academic-talk',
    title: 'Ideas in computing: campus talk',
    description: 'An academic talk on current topics in computing.',
    venue: 'Seminar Hall',
    category: 'academic',
    organizer: 'Computer Science Department',
    startsInDays: 3,
    startHour: 14,
    durationHours: 1,
  },
  {
    seed_key: 'sample-event-cultural-evening',
    title: 'Campus cultural evening',
    description: 'An evening of student performances and campus activities.',
    venue: 'The Quad',
    category: 'cultural',
    organizer: 'Student Activities',
    startsInDays: 8,
    startHour: 17,
    durationHours: 3,
  },
  {
    seed_key: 'sample-event-sports-meet',
    title: 'Interdepartment sports meet',
    description: 'A friendly sports meet with events for campus teams.',
    venue: 'Playground',
    category: 'sports',
    organizer: 'Sports Committee',
    startsInDays: -2,
    startHour: 9,
    durationHours: 3,
  },
]

function localDateParts(date) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date)
  return Object.fromEntries(parts.map(({ type, value }) => [type, value]))
}

function indiaDateTime(dayOffset, hour, durationHours) {
  const today = localDateParts(new Date())
  const date = new Date(Date.UTC(Number(today.year), Number(today.month) - 1, Number(today.day) + dayOffset))
  const localDate = date.toISOString().slice(0, 10)
  const start = `${localDate}T${String(hour).padStart(2, '0')}:00:00+05:30`
  const endHour = hour + durationHours
  const endDate = endHour >= 24
    ? new Date(Date.UTC(Number(today.year), Number(today.month) - 1, Number(today.day) + dayOffset + 1)).toISOString().slice(0, 10)
    : localDate
  const end = `${endDate}T${String(endHour % 24).padStart(2, '0')}:00:00+05:30`
  return { starts_at: start, ends_at: end }
}

const upsertAnnouncement = db.prepare(`
  INSERT INTO announcements (title, body, category, is_pinned, created_by, seed_key)
  VALUES (@title, @body, @category, @is_pinned, @created_by, @seed_key)
  ON CONFLICT(seed_key) DO UPDATE SET
    title = excluded.title,
    body = excluded.body,
    category = excluded.category,
    is_pinned = excluded.is_pinned,
    is_active = 1,
    updated_at = CURRENT_TIMESTAMP
`)

const upsertEvent = db.prepare(`
  INSERT INTO events (
    title, description, venue, location_id, starts_at, ends_at, category,
    organizer, registration_url, is_public, created_by, seed_key
  ) VALUES (
    @title, @description, @venue, @location_id, @starts_at, @ends_at, @category,
    @organizer, @registration_url, @is_public, @created_by, @seed_key
  )
  ON CONFLICT(seed_key) DO UPDATE SET
    title = excluded.title,
    description = excluded.description,
    venue = excluded.venue,
    location_id = excluded.location_id,
    starts_at = excluded.starts_at,
    ends_at = excluded.ends_at,
    category = excluded.category,
    organizer = excluded.organizer,
    registration_url = excluded.registration_url,
    is_public = excluded.is_public,
    status = 'scheduled',
    is_active = 1,
    updated_at = CURRENT_TIMESTAMP
`)

export function seedSampleContent() {
  const admin = db.prepare('SELECT id FROM users WHERE email = ? AND role = ?').get('admin@bmsit.in', 'admin')
  if (!admin) throw new Error('Seed the admin account before seeding sample announcements and events')
  const linkedLocationId = campusLocations.find(({ id }) => id === 'b-s-narayan-block')?.id ?? null
  const seedRows = db.transaction(() => {
    for (const announcement of sampleAnnouncements) {
      upsertAnnouncement.run({ ...announcement, created_by: admin.id })
    }
    for (const definition of sampleEventDefinitions) {
      const { starts_at, ends_at } = indiaDateTime(
        definition.startsInDays,
        definition.startHour,
        definition.durationHours,
      )
      upsertEvent.run({
        seed_key: definition.seed_key,
        title: definition.title,
        description: definition.description,
        venue: definition.venue,
        location_id: definition.linkLocation ? linkedLocationId : null,
        starts_at,
        ends_at,
        category: definition.category,
        organizer: definition.organizer,
        registration_url: definition.registration_url ?? null,
        is_public: definition.is_public ? 1 : 0,
        created_by: admin.id,
      })
    }
  })
  seedRows()
}

export const sampleAnnouncementCount = sampleAnnouncements.length
export const sampleEventCount = sampleEventDefinitions.length
