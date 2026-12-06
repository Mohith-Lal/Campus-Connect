# Campus Connect: project rules
- Class-scale project: ~50 students, 6-7 faculty, 1 admin. Do not over-engineer.
- Frontend: Vite + React 19 + Tailwind + react-leaflet, in /src. Backend goes in /backend (Node.js ESM, Express, SQLite via better-sqlite3).
- Never modify the routing/navigation logic: src/utils/*, src/data/walkingGraph.js, campusConnections.js, walkingPaths.js, or the GeoJSON. Existing tests must keep passing.
- Location IDs are string slugs (e.g. 'sir-c-v-raman-block'). Keep them as primary keys.
- Backend structure: backend/src/{config,routes,controllers,services,middleware,validators,utils}, backend/db/schema.sql, backend/db/seed.js.
- Validate every request body with zod. All errors go through one error middleware and return { error: "message" }.
- Passwords hashed with bcrypt. Auth is JWT in the Authorization: Bearer header. Roles: student, faculty, admin. Role is set only in the database or by admin, never by the client at registration.
- Never commit .env. Keep .env.example updated.
- After each task: run lint, run existing tests, run the backend tests, and summarise what changed and how to run it.
