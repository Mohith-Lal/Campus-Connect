CREATE TABLE IF NOT EXISTS campus_locations (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  category TEXT NOT NULL,
  description TEXT,
  latitude REAL NULL,
  longitude REAL NULL,
  facilities TEXT NOT NULL DEFAULT '[]',
  is_active INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  email TEXT UNIQUE NOT NULL,
  name TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('student', 'faculty', 'admin')),
  roll_no TEXT NULL,
  is_active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS faculty (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER UNIQUE NULL REFERENCES users(id),
  name TEXT NOT NULL,
  designation TEXT NULL,
  department TEXT NOT NULL DEFAULT 'Computer Science',
  subjects TEXT NOT NULL DEFAULT '[]',
  staff_room TEXT NULL,
  phone TEXT NULL,
  photo_url TEXT NULL,
  is_active INTEGER NOT NULL DEFAULT 1,
  official_email TEXT NULL,
  profile_url TEXT NULL,
  source_key TEXT NULL UNIQUE,
  verification_status TEXT NOT NULL DEFAULT 'needs_verification'
    CHECK (verification_status IN ('verified','needs_verification','missing_photo')),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS conversations (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  student_id INTEGER NOT NULL REFERENCES users(id),
  faculty_user_id INTEGER NOT NULL REFERENCES users(id),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  last_message_at TEXT NULL,
  UNIQUE (student_id, faculty_user_id)
);

CREATE INDEX IF NOT EXISTS idx_conversations_student
  ON conversations(student_id);

CREATE INDEX IF NOT EXISTS idx_conversations_faculty_user
  ON conversations(faculty_user_id);

CREATE TABLE IF NOT EXISTS messages (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  conversation_id INTEGER NOT NULL REFERENCES conversations(id),
  sender_id INTEGER NOT NULL REFERENCES users(id),
  body TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  read_at TEXT NULL
);

CREATE INDEX IF NOT EXISTS idx_messages_conversation_created
  ON messages(conversation_id, created_at);

CREATE TABLE IF NOT EXISTS timetable_entries (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  faculty_id INTEGER NOT NULL REFERENCES faculty(id),
  section TEXT NOT NULL,
  subject TEXT NOT NULL,
  day_of_week INTEGER NOT NULL CHECK (day_of_week BETWEEN 1 AND 7),
  start_time TEXT NOT NULL,
  end_time TEXT NOT NULL,
  room TEXT NULL,
  is_seeded INTEGER NOT NULL DEFAULT 0,
  seed_key TEXT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CHECK (start_time < end_time)
);

CREATE INDEX IF NOT EXISTS idx_timetable_faculty_day_time
  ON timetable_entries(faculty_id, day_of_week, start_time);

CREATE TABLE IF NOT EXISTS availability_overrides (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  faculty_id INTEGER NOT NULL REFERENCES faculty(id),
  starts_at TEXT NOT NULL,
  ends_at TEXT NOT NULL,
  status TEXT NOT NULL,
  reason TEXT NULL,
  is_active INTEGER NOT NULL DEFAULT 1,
  created_by INTEGER NULL REFERENCES users(id),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CHECK (starts_at < ends_at)
);

CREATE TABLE IF NOT EXISTS calendar_holidays (
  local_date TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  is_active INTEGER NOT NULL DEFAULT 1,
  created_by INTEGER NULL REFERENCES users(id),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS announcements (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  category TEXT NOT NULL CHECK (category IN ('academic', 'exam', 'assignment', 'class_update', 'event', 'general')),
  is_pinned INTEGER NOT NULL DEFAULT 0,
  created_by INTEGER NOT NULL REFERENCES users(id),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NULL,
  is_active INTEGER NOT NULL DEFAULT 1,
  seed_key TEXT UNIQUE NULL
);

CREATE INDEX IF NOT EXISTS idx_announcements_created_at
  ON announcements(created_at);

CREATE TABLE IF NOT EXISTS events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  title TEXT NOT NULL,
  description TEXT NULL,
  venue TEXT NULL,
  location_id TEXT NULL REFERENCES campus_locations(id),
  starts_at TEXT NOT NULL,
  ends_at TEXT NULL,
  category TEXT NOT NULL CHECK (category IN ('workshop', 'academic', 'cultural', 'sports', 'other')),
  organizer TEXT NULL,
  registration_url TEXT NULL,
  is_public INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'scheduled' CHECK (status IN ('scheduled', 'cancelled')),
  created_by INTEGER NOT NULL REFERENCES users(id),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NULL,
  is_active INTEGER NOT NULL DEFAULT 1,
  seed_key TEXT UNIQUE NULL
);

CREATE INDEX IF NOT EXISTS idx_events_starts_at
  ON events(starts_at);

CREATE TABLE IF NOT EXISTS event_bookmarks (
  user_id INTEGER NOT NULL REFERENCES users(id),
  event_id INTEGER NOT NULL REFERENCES events(id),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (user_id, event_id)
);

-- Additive faculty availability request and timetable verification records.
CREATE TABLE IF NOT EXISTS faculty_availability_requests (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  public_id TEXT NOT NULL UNIQUE,
  student_id INTEGER NOT NULL REFERENCES users(id),
  faculty_id INTEGER NOT NULL REFERENCES faculty(id),
  reason TEXT NOT NULL,
  request_type TEXT NOT NULL CHECK (request_type IN ('normal','urgent')),
  requested_mode TEXT NOT NULL CHECK (requested_mode IN ('asap','preferred')),
  requested_at TEXT NULL,
  additional_message TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','accepted','rejected','alternative_time_suggested','expired','cancelled')),
  response_message TEXT NULL,
  meeting_at TEXT NULL,
  suggested_at TEXT NULL,
  suggested_decision TEXT NULL CHECK (suggested_decision IN ('confirmed','declined') OR suggested_decision IS NULL),
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  responded_at TEXT NULL
);
CREATE INDEX IF NOT EXISTS idx_faculty_requests_student_created ON faculty_availability_requests(student_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_faculty_requests_faculty_status ON faculty_availability_requests(faculty_id, status, created_at DESC);
CREATE TABLE IF NOT EXISTS faculty_request_responses (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  request_id INTEGER NOT NULL REFERENCES faculty_availability_requests(id),
  responder_id INTEGER NOT NULL REFERENCES users(id),
  action TEXT NOT NULL CHECK (action IN ('accepted','rejected','alternative_time_suggested','suggestion_confirmed','suggestion_declined','cancelled')),
  message TEXT NOT NULL DEFAULT '',
  meeting_at TEXT NULL,
  created_at TEXT NOT NULL,
  UNIQUE(request_id, action)
);
CREATE TABLE IF NOT EXISTS notifications (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id),
  kind TEXT NOT NULL,
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  request_id INTEGER NULL REFERENCES faculty_availability_requests(id),
  created_at TEXT NOT NULL,
  read_at TEXT NULL
);
CREATE INDEX IF NOT EXISTS idx_notifications_user_unread ON notifications(user_id, read_at, created_at DESC);
CREATE TABLE IF NOT EXISTS faculty_request_settings (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  daily_limit INTEGER NOT NULL DEFAULT 3,
  faculty_cooldown_minutes INTEGER NOT NULL DEFAULT 30,
  pending_limit INTEGER NOT NULL DEFAULT 2,
  response_window_minutes INTEGER NOT NULL DEFAULT 10
);
INSERT OR IGNORE INTO faculty_request_settings (id) VALUES (1);
