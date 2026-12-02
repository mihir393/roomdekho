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
- **API:** [Hono](https://hono.dev) REST API under `/api/v1`, running as a **Cloudflare Pages Function** on the same domain as the site (and on Node for local development and tests). Zod validation.
- **Database:** **Supabase Postgres** via `postgres.js` (geo search with `earthdistance`, full-text search with `tsvector`). Row Level Security is on with no policies, so Supabase's public REST API exposes nothing; only the API can read or write.
- **Auth:** passwords in **Supabase Auth**, called by the API with the service role key. The API issues its own 15-minute access token and a refresh token in an httpOnly, SameSite cookie. Locally a built-in bcrypt provider is used instead.
- **Images:** **Supabase Storage** (public bucket `listing-images`). The API hands out signed upload URLs scoped to the owner's folder; the browser uploads straight to Supabase. Local disk fallback in development.
- **Shared:** `shared/` holds the rent-estimate function, WhatsApp message builder, constants and formatters used by both client and server

```
client/              React app (seeker site, owner dashboard, admin panel)
functions/api/       Cloudflare Pages Function that runs the API
server/              API source (Hono), auth/storage providers, scripts, API tests
supabase/migrations/ Database schema, the public-visibility view, storage bucket
shared/              Pure functions shared by client and server, with unit tests
```

## Local setup

Requirements: **Node.js 20+** and a Postgres database. The easiest is a free **Supabase** project (the same one you deploy with); a local Postgres 15+ also works.

```bash
npm install                      # installs all three workspaces
cp .env.example server/.env      # then fill in DATABASE_URL (and the Supabase keys if you use Supabase)
npm run db:migrate               # creates the tables, the visibility view and the storage bucket
npm run seed:admin               # creates the first admin from ADMIN_EMAIL / ADMIN_PASSWORD
npm run seed:sample              # optional: demo owners, PGs (incl. Sunrise Boys PG) and a seeker
npm run dev:server               # API on http://localhost:4000
npm run dev:client               # site on http://localhost:5173 (proxies /api to the server)
```

Local Postgres with Docker: `docker run -d -p 5432:5432 -e POSTGRES_HOST_AUTH_METHOD=trust --name roomdekho-pg postgres:16`, then `DATABASE_URL=postgres://postgres@localhost:5432/postgres`.

With `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` set, local development also uses Supabase Auth and Storage. Without them it uses the built-in bcrypt provider and stores photos in `server/uploads`.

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
| `DATABASE_URL` | Supabase **transaction pooler** connection string (port 6543) |
| `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` | Supabase project URL and service role key (server only, never in the client) |
| `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET` | Long random secrets (required in production) |
| `SITE_URL` / `CORS_ORIGINS` | The site's URL and any extra allowed origins |
| `COOKIE_SECURE`, `COOKIE_SAMESITE` | Refresh cookie flags (`Secure` is on by default in production) |
| `AUTH_PROVIDER`, `STORAGE_PROVIDER` | `supabase` or `local`; chosen automatically from the Supabase keys |
| `ADMIN_EMAIL`, `ADMIN_PASSWORD`, `ADMIN_NAME` | First admin for `npm run seed:admin` |
| `NOMINATIM_USER_AGENT` | Identifies your app to OpenStreetMap's geocoder |

## Tests

```bash
npm test
```

- `shared/test`: rent estimate (every duration, extras, deposit), WhatsApp message (exact template), link encoding, booking validation, phone normalisation, Indian money format.
- `server/test`: auth (register, login, refresh, logout, suspended users, admin login), role access (owner isolation returns 404, admin-only routes, approval gate), the public visibility rule (list, featured, detail, inquiries, reports), search filters, sorting and distance, inquiries never changing availability, admin moderation and the activity log, Supabase Auth and Storage providers (with mocked Supabase responses), favourites.

Server tests need a Postgres server. Each run creates and drops its own database. Set `TEST_DATABASE_URL` to a server you can create databases on (default `postgres://postgres@localhost:5432/postgres`). Do not point it at your production Supabase database.

## Deployment (Supabase + Cloudflare Pages)

Everything runs on free tiers: Supabase for the database, auth and photos, Cloudflare Pages for the site and the API.

**1. Supabase**
1. Create a project at [supabase.com](https://supabase.com) (region: Mumbai, `ap-south-1`, is closest to Indian users).
2. **SQL Editor:** paste and run `supabase/migrations/0001_schema.sql`, then `0002_storage.sql`. (Or from your computer: put the connection string in `server/.env` and run `npm run db:migrate`.)
3. **Authentication → Sign In / Providers → Email:** keep Email enabled. The API creates users already confirmed, so no confirmation emails are sent.
4. Copy, from **Project Settings → API**: the Project URL and the `service_role` key. From **Connect**: the *Transaction pooler* connection string (port 6543), with your database password filled in.

**2. First admin.** On your computer, with `DATABASE_URL`, `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `ADMIN_EMAIL` and `ADMIN_PASSWORD` in `server/.env`: `npm run seed:admin` (and optionally `npm run seed:sample` for demo listings).

**3. Cloudflare Pages**
1. Cloudflare dashboard → **Workers & Pages → Create → Pages → Connect to Git**, pick this repository.
2. Build settings: framework preset *None*, build command `npm run build`, output directory `client/dist`. (These are also in `wrangler.toml`.)
3. **Settings → Variables and Secrets** (Production), add as *Secret*: `DATABASE_URL`, `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`. Add as text: `SITE_URL` (e.g. `https://roomdekho.pages.dev`), `NOMINATIM_USER_AGENT`. `NODE_ENV`, the provider choice and the bucket name come from `wrangler.toml`.
4. Deploy. The site and the API (`/api/v1/health`) are served from the same domain, so no CORS or cross-site cookie setup is needed. Each push to the production branch redeploys.
5. Optional: add your own domain under **Custom domains** and update `SITE_URL`.

Security headers for the site are in `client/public/_headers`; unknown paths fall back to the React app.

## API overview

All routes are under `/api/v1`. Errors always look like `{ "error": { "code", "message", "fields?" } }`.

- **Auth:** `POST /auth/register`, `POST /auth/register-owner`, `POST /auth/login`, `POST /auth/refresh`, `POST /auth/logout`, `GET|PATCH /auth/me`, `POST /auth/change-password`, `POST /admin/auth/login`
- **Public:** `GET /properties` (q, city, locality, lat, lng, radiusKm, minRent, maxRent, roomCategory[], gender, amenities[], duration, sort, page, limit), `GET /properties/featured?type=recent|popular`, `GET /properties/suggestions?q=`, `GET /properties/:slug`, `POST /inquiries`, `POST /reports`, `GET /geocode?q=`
- **Seeker:** `GET /me/favorites`, `POST|DELETE /me/favorites/:propertyId`, `GET /me/inquiries`
- **Owner:** `GET|PATCH /owner/profile`, `GET /owner/overview`, `GET|POST /owner/properties`, `GET|PATCH|DELETE /owner/properties/:id`, `POST /owner/properties/:id/submit`, `PATCH /owner/properties/:id/publish`, `POST /owner/properties/:id/rooms`, `PATCH|DELETE /owner/rooms/:roomId`, `PATCH /owner/rooms/:roomId/availability`, `POST /owner/uploads/signature` (Supabase signed upload URL), `POST /owner/uploads/local` (dev), `GET /owner/inquiries`, `PATCH /owner/inquiries/:id`
- **Admin:** `GET /admin/stats`, `GET /admin/owners`, `PATCH /admin/owners/:id/verify`, `GET /admin/properties`, `GET /admin/properties/:id`, `PATCH /admin/properties/:id/verify`, `PATCH /admin/properties/:id/remove`, `GET /admin/users`, `PATCH /admin/users/:id/status`, `POST /admin/admins`, `GET /admin/reports`, `PATCH /admin/reports/:id`, `GET /admin/activity`

## Key rules (enforced on the server)

- **Public visibility** lives in one database view, `public_properties` (`supabase/migrations/0001_schema.sql`), and every public read goes through it: a property is public only if it is approved, published, not removed, and its owner is active and approved. Hidden listings return 404, including by direct link.
- **Owner isolation:** every owner query is scoped by `owner_id`; another owner's resources return 404.
- **Approval gate:** pending or rejected owners can log in and edit their profile but cannot create, edit, publish or upload.
- **Material edits** (name, description, address, location, photos) to an approved listing send it back to `pending`. Rent, deposit and availability edits do not.
- **WhatsApp clicks never change availability.** Only the owner's availability endpoint does.
- Suspended users cannot log in, and their access and refresh tokens stop working immediately.
