# RoomDekho

A marketplace where **PG owners list properties and rooms**, and **students and working professionals** search, compare and contact owners to book by location, budget, room type and rental duration.

Booking is not processed on the platform. A seeker picks a room, sees the full estimated cost, and is handed off to the owner on **WhatsApp** with a pre-filled message. The owner confirms and updates availability.

| Area | Who | URL |
|---|---|---|
| Seeker website | Public visitors and seekers | `/` |
| Owner dashboard | Approved PG owners | `/owner/*` |
| Admin panel | Platform admins | `/admin/*` (login at `/admin/login`) |

## Tech stack

- **Client:** React 18 (Vite), React Router, Tailwind CSS, TanStack Query, React Hook Form + Zod, Leaflet + OpenStreetMap (behind a map adapter)
- **Server:** Node.js + Express REST API under `/api/v1`, MongoDB + Mongoose, Zod validation
- **Auth:** 15-minute JWT access token + refresh token in an httpOnly, SameSite cookie; bcrypt (cost 12)
- **Images:** Cloudinary signed uploads (local disk fallback in development)
- **Shared:** `shared/` holds the rent-estimate function, WhatsApp message builder, constants and formatters used by both client and server

```
client/   React app (seeker site, owner dashboard, admin panel)
server/   Express API, Mongoose models, seed scripts, API tests
shared/   Pure functions shared by client and server, with unit tests
```

## Local setup

Requirements: **Node.js 20+** and **MongoDB 6+** (local, Docker, or a free MongoDB Atlas cluster).

```bash
npm install                      # installs all three workspaces
cp .env.example server/.env      # then edit server/.env
npm run seed:admin               # creates the first admin from ADMIN_EMAIL / ADMIN_PASSWORD
npm run seed:sample              # optional: demo owners, PGs (incl. Sunrise Boys PG) and a seeker
npm run dev:server               # API on http://localhost:4000
npm run dev:client               # site on http://localhost:5173 (proxies /api to the server)
```

**No MongoDB installed?** `npm run demo` starts the API with an in-memory MongoDB and sample data (admin `admin@roomdekho.test` / `Admin12345`), then run `npm run dev:client`. Data resets on restart.

Quick MongoDB with Docker: `docker run -d -p 27017:27017 --name roomdekho-mongo mongo:7`

### Demo accounts (after `npm run seed:sample`)

Password for all: `SEED_DEMO_PASSWORD` (default `Password123`).

| Role | Email | Log in at |
|---|---|---|
| Approved owner | `owner.rakesh@roomdekho.test` | `/owner/login` |
| Approved owner | `owner.priya@roomdekho.test` | `/owner/login` |
| Pending owner | `owner.amit@roomdekho.test` | `/owner/login` |
| Seeker | `seeker.demo@roomdekho.test` | `/login` |
| Admin | your `ADMIN_EMAIL` | `/admin/login` |

`seed:sample --reset` deletes and recreates the sample data. The sample WhatsApp numbers are placeholders, so change them under Owner → Profile before testing the WhatsApp hand-off.

## Environment variables

All variables are documented in [`.env.example`](.env.example). The important ones:

| Variable | Purpose |
|---|---|
| `MONGODB_URI` | MongoDB connection string |
| `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET` | Long random secrets (required in production) |
| `CLIENT_URL` / `CORS_ORIGINS` | Allowed front-end origins (strict CORS allowlist) |
| `PUBLIC_SERVER_URL` | Public URL of the API, used for local-upload URLs |
| `COOKIE_SECURE`, `COOKIE_SAMESITE` | Refresh cookie flags (`Secure` is on by default in production) |
| `CLOUDINARY_*` | Cloudinary credentials. If blank, uploads go to `server/uploads` (dev only) |
| `ADMIN_EMAIL`, `ADMIN_PASSWORD`, `ADMIN_NAME` | First admin for `npm run seed:admin` |
| `SEED_ADMIN_ON_START` | `true` creates the first admin at boot if missing (for hosts without a shell) |
| `NOMINATIM_USER_AGENT` | Identifies your app to OpenStreetMap's geocoder |
| `TRUST_PROXY` | `1` behind a load balancer so rate limits see real client IPs |

## Tests

```bash
npm test
```

- `shared/test`: rent estimate (every duration, extras, deposit), WhatsApp message (exact template), link encoding, booking validation, phone normalisation, Indian money format.
- `server/test`: auth (register, login, refresh, logout, suspended users, admin login), role access (owner isolation returns 404, admin-only routes, approval gate), the public visibility rule (list, featured, detail, inquiries, reports), search filters and sorting, inquiries never changing availability, admin moderation and the activity log.

Server tests start an in-memory MongoDB via `mongodb-memory-server` (downloads a MongoDB binary on first run). To use an existing MongoDB instead: `MONGODB_TEST_URI=mongodb://127.0.0.1:27017 npm test`.

## Deployment

The simplest setup is **one web service** that runs the API and serves the built client (`server` serves `client/dist` when `NODE_ENV=production`).

1. Create a free **MongoDB Atlas** cluster, a database user, and allow access from your host. Copy the connection string.
2. Create a **Cloudinary** account and copy the cloud name, API key and secret.
3. On **Render** (a `render.yaml` blueprint is included): New → Blueprint → pick this repo. Fill in `MONGODB_URI`, `PUBLIC_SERVER_URL` and `CLIENT_URL` (both your Render URL, e.g. `https://roomdekho.onrender.com`), the Cloudinary keys, and `ADMIN_EMAIL` / `ADMIN_PASSWORD`. The first admin is created at start-up.
   - Build: `npm ci --include=dev && npm run build` · Start: `node server/src/index.js` · Health check: `/api/v1/health`
4. Open the site, log in at `/admin/login`, and optionally run `npm run seed:sample` once against the production database from your machine for demo content.

Other hosts (Railway, Fly.io, a VPS) work the same way. To host the client separately (e.g. Vercel), build it with `VITE_API_URL=https://your-api`, add that origin to `CORS_ORIGINS`, and set `COOKIE_SAMESITE=none` with `COOKIE_SECURE=true`.

## API overview

All routes are under `/api/v1`. Errors always look like `{ "error": { "code", "message", "fields?" } }`.

- **Auth:** `POST /auth/register`, `POST /auth/register-owner`, `POST /auth/login`, `POST /auth/refresh`, `POST /auth/logout`, `GET|PATCH /auth/me`, `POST /auth/change-password`, `POST /admin/auth/login`
- **Public:** `GET /properties` (q, city, locality, lat, lng, radiusKm, minRent, maxRent, roomCategory[], gender, amenities[], duration, sort, page, limit), `GET /properties/featured?type=recent|popular`, `GET /properties/suggestions?q=`, `GET /properties/:slug`, `POST /inquiries`, `POST /reports`, `GET /geocode?q=`
- **Seeker:** `GET /me/favorites`, `POST|DELETE /me/favorites/:propertyId`, `GET /me/inquiries`
- **Owner:** `GET|PATCH /owner/profile`, `GET /owner/overview`, `GET|POST /owner/properties`, `GET|PATCH|DELETE /owner/properties/:id`, `POST /owner/properties/:id/submit`, `PATCH /owner/properties/:id/publish`, `POST /owner/properties/:id/rooms`, `PATCH|DELETE /owner/rooms/:roomId`, `PATCH /owner/rooms/:roomId/availability`, `POST /owner/uploads/signature`, `POST /owner/uploads/local` (dev), `GET /owner/inquiries`, `PATCH /owner/inquiries/:id`
- **Admin:** `GET /admin/stats`, `GET /admin/owners`, `PATCH /admin/owners/:id/verify`, `GET /admin/properties`, `GET /admin/properties/:id`, `PATCH /admin/properties/:id/verify`, `PATCH /admin/properties/:id/remove`, `GET /admin/users`, `PATCH /admin/users/:id/status`, `POST /admin/admins`, `GET /admin/reports`, `PATCH /admin/reports/:id`, `GET /admin/activity`

## Key rules (enforced on the server)

- **Public visibility** lives in one helper, `server/src/services/visibility.js`: a property is public only if it is approved, published, not removed, and its owner is active and approved. Hidden listings return 404, including by direct link.
- **Owner isolation:** every owner query is scoped by `ownerId`; another owner's resources return 404.
- **Approval gate:** pending or rejected owners can log in and edit their profile but cannot create, edit, publish or upload.
- **Material edits** (name, description, address, location, photos) to an approved listing send it back to `pending`. Rent, deposit and availability edits do not.
- **WhatsApp clicks never change availability.** Only the owner's availability endpoint does.
- Suspended users cannot log in, and their access and refresh tokens stop working immediately.
