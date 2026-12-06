# Campus Connect

Campus Connect is a campus information app for BMS Institute of Technology and Management. It brings the campus map, faculty availability, schedules, notices, events, private student-faculty messages, and a college information assistant into one place. Visitors can browse public campus information without an account; students, faculty, and administrators sign in for their role-specific features.

## Features

- Interactive campus map with walking routes
- Faculty directory and timetable-based live availability
- Faculty availability toggle for schedule changes
- Navigate to a faculty member's current mapped destination
- Announcements and events
- Private student-faculty messaging
- AI assistant grounded in college knowledge files and live campus data
- Visitor mode for public locations, events, and the visitor assistant

## Tech stack

- Frontend: React 19, Vite, Tailwind CSS, Leaflet and React Leaflet
- Backend: Node.js, Express 5, SQLite (`better-sqlite3`)
- Authentication: JWT bearer tokens; passwords use bcrypt hashes
- Validation: Zod
- AI provider: Groq API

## Quick start

### Prerequisites

Install Node.js 22.12 or newer (or Node.js 20.19 or newer) and npm. These versions satisfy the current Vite requirement.

1. Clone the repository and open its folder:

   ```sh
   git clone <repository-url>
   cd Campus-Connect
   ```

2. Install dependencies and create `backend/.env` from the example:

   ```sh
   npm run setup
   ```

3. Edit `backend/.env`. Replace `JWT_SECRET` with a long random value. For example:

   ```sh
   node -e "console.log(require('node:crypto').randomBytes(48).toString('base64url'))"
   ```

   To enable the AI assistant, create a free API key at [Groq Console](https://console.groq.com/keys) and set `GROQ_API_KEY`. Keep `GROQ_MODEL=openai/gpt-oss-120b` unless you intentionally choose another model supported by your Groq account. The app can run without a key, but assistant requests will return a setup message.

4. Create the local SQLite database and sample data:

   ```sh
   npm run seed
   ```

5. Start the frontend and backend together:

   ```sh
   npm run dev:all
   ```

Open the frontend at <http://localhost:5173>. The backend API is at <http://localhost:5000/api>; its health check is <http://localhost:5000/api/health>.

### Demo accounts

The seed creates an admin account, six faculty accounts, and student accounts numbered 1001 through 1067. These sample credentials are for local development only:

| Role | Email | Default password |
| --- | --- | --- |
| Admin | `admin@bmsit.in` | `Admin@123` |
| Faculty | `mamatha@gmail.com` (other faculty emails are in `backend/db/seed.js`) | `Faculty@123` |
| Student | `24ug1bycs1001@bmsit.in` through `24ug1bycs1067@bmsit.in` | `Student@123` |

**Change every seeded password before hosting this app publicly.** In production, the backend warns at startup if seeded passwords remain. To randomize every account and create a one-time local credentials CSV, use `npm --prefix backend run reset-passwords`. Store `backend/passwords-<date>.csv` securely, distribute credentials through a safe channel, and delete the file when it is no longer needed. The file is ignored by Git.

## Permissions

| Capability | Visitor | Student | Faculty | Admin |
| --- | --- | --- | --- | --- |
| Browse public campus locations and public events | Yes | Yes | Yes | Yes |
| Use visitor assistant | Yes | Yes | Yes | Yes |
| View faculty, availability, timetables, announcements, and events | No | Yes | Yes | Yes |
| Use signed-in assistant | No | Yes | Yes | Yes |
| Start a private conversation with faculty | No | Yes | No | No |
| Read and reply to conversations they belong to | No | Student's own | Faculty's own | No message access |
| Change availability | No | No | Own account | Any faculty account |
| Create/manage announcements and events | No | No | Own content | Any content |
| Manage faculty profiles and campus locations | No | No | No | Yes |
| Manage timetable through the API | No | No | No | No |

All signed-in roles can read the timetable endpoint. Timetable data is currently edited in the seed file described below.

## Faculty availability

Availability is calculated using the timetable in Asia/Kolkata time. For a faculty member with a timetable, an active override takes priority over a holiday; a holiday takes priority over a scheduled class; a scheduled class takes priority over off-hours; otherwise the member is available. Faculty without timetable entries have `unknown` availability. College hours are weekdays from 08:30 through 16:10. The next scheduled class is included when one is available.

Faculty can use the **Simulate time** control during development to inspect a schedule at another time. API requests can also pass `?at=<ISO date>` to availability routes, or an `at` value to the signed-in assistant. These test inputs are ignored when `NODE_ENV=production`.

## Editing data

- **Timetable:** edit `backend/db/timetableSeed.js`. Seeded timetable rows are marked and refreshed by later seed runs. Unseeded timetable rows are preserved.
- **Faculty details:** edit the `facultyAccounts` and `facultyDirectoryDetails` arrays in `backend/db/seed.js`. Blank profile fields preserve existing database edits.
- **Room-to-map destinations:** edit `backend/src/config/roomLocations.js`. Values are campus location IDs from `src/data/campusLocations.js`; set `null` until a room's building is known or mapped.
- **Campus map places:** edit `src/data/campusLocations.js` and the related map data. Keep location IDs stable.
- **College knowledge:** edit Markdown files in `backend/knowledge/*.md`. Keep the `Tags:` and `Audience:` metadata lines; the audience controls signed-in versus visitor knowledge. Restart the backend to reload files.
- **Academic calendar:** edit `backend/data/academicCalendar.json`. Restart the backend after changes.
- **Holidays:** edit `backend/db/academicCalendarSeed.js` and re-seed. Calendar seed rows are upserted by date.
- **Sample announcements and events:** edit `backend/db/announcementsSeed.js`. Rows with a `seed_key` are sample rows; rows created by users are retained.

## Project layout

```text
Campus-Connect/
├── backend/
│   ├── db/                 # schema, seeds, and SQLite data (ignored)
│   ├── data/               # academic calendar source data
│   ├── knowledge/          # assistant knowledge files
│   ├── scripts/            # backup and password reset tools
│   ├── src/
│   │   ├── config/         # database, auth, room mappings
│   │   ├── controllers/    # API handlers
│   │   ├── middleware/     # auth, validation, and security middleware
│   │   ├── routes/         # Express route groups
│   │   ├── services/       # availability, AI, calendar, knowledge
│   │   └── validators/     # Zod request schemas
│   └── tests/              # backend tests
├── scripts/                # cross-platform root setup helper
└── src/
    ├── components/         # shared React components
    ├── data/               # campus place data
    ├── pages/               # app pages
    └── utils/               # frontend helpers and tests
```

## Tests and maintenance

From the repository root:

```sh
npm run lint
npm test
npm run build
npm --prefix backend test
```

Create a SQLite backup with:

```sh
npm run backup
```

It writes `backend/backups/campus-<timestamp>.db`; backups are ignored by Git. Back up before major data edits and store copies separately if they need to survive a local machine failure.

### Message history

Messages are stored permanently in the SQLite database file (`backend/db/campus.db` by default), across page switches and backend restarts. `npm run backup` copies that database file to `backend/backups/`.

## Security notes

- Never commit `backend/.env` or paste secrets into source code. `.env.example` contains placeholders only.
- Use a strong `JWT_SECRET`; production refuses a missing or placeholder value.
- CORS uses the comma-separated origins in `CLIENT_ORIGIN`. `TRUST_PROXY` should be enabled only behind a trusted proxy.
- Login and assistant requests are rate limited. API JSON bodies are limited to 100 KB.
- Visitor mode is public and read-only for locations and public events; its assistant has a limited public tool set. Student and faculty data requires login.
- Message content is private to the student and faculty members in the conversation. Administrators cannot read message content.
- Password reset CSV files contain plaintext temporary passwords. Keep the output private and remove it after secure distribution.

## Known limitations

- Faculty location is inferred from the timetable and is building-level only.
- CN lab room 307 and the Lab Block 6th floor staff room do not have mapped campus locations yet, so their destinations show as text.
- Boys' Hostel has no map coordinates yet.
- The assistant answers only from college knowledge files and live app data. It may say, “I don't have that information yet.”
- Semester end examination dates are not in the academic calendar.
- Seeded timetable, faculty, and calendar data are for 5th semester section N only.
- Seeded student names are placeholders such as “Student 1001.”
- Announcement and event seed records are sample data.

## Troubleshooting

- **Backend says `JWT_SECRET must be set`:** copy `.env.example` to `backend/.env` with `npm run setup`, then set a non-placeholder `JWT_SECRET`.
- **A port is already in use:** stop the process using port 5173 or 5000, or change the corresponding port setting.
- **PowerShell blocks `npm.ps1`:** use `npm.cmd` in place of `npm` for that command (for example, `npm.cmd run dev:all`).
- **Font package cannot be found:** run `npm run setup` again to install both root and backend dependencies.
- **Assistant returns 503:** add a valid `GROQ_API_KEY` to `backend/.env` and restart the backend.
- **Public events are empty:** run `npm run seed` and reload the page.
- **You changed an assistant knowledge file:** restart the backend so it reloads the knowledge base.

## Hosting notes

Hosting is not needed for local use. Before deployment, set `NODE_ENV=production`, use a strong unique `JWT_SECRET`, set `CLIENT_ORIGIN` to the real frontend origin(s), and use a persistent disk for the SQLite file. Set `TRUST_PROXY=true` only when the backend is behind a trusted proxy that controls the forwarding headers. Change seeded passwords before making the service public.
