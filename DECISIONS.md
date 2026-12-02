# Decisions

Choices made where the spec was ambiguous or left room. Each one is the simplest reasonable option; change them if they don't match your intent.

## Product

1. **Platform name is RoomDekho** (requested by the project owner). It is used in the UI and in the WhatsApp message template (`PLATFORM_NAME` in `shared/src/constants.js`).
2. **Draft vs. pending.** A new property starts as a **Draft** (`submittedAt` empty) so half-finished listings don't land in the admin queue. The owner submits it from the last step of the form, which requires at least one photo and one active room type. Material edits to an approved listing re-submit it automatically.
3. **Publishing is independent of approval.** Owners may toggle Publish while a listing is pending; it only becomes public once both are true (spec section 6).
4. **Owners can't edit listings an admin removed.** They can still see them, with the reason.
5. **"Popular" ranking** = inquiries × 3 + page views over the last 30 days (inquiries are rarer and stronger intent). Views are counted per day in a small `property_views` table. Listings without recent activity follow, ordered by all-time inquiries and views, so the section is never empty.
6. **Waitlist inquiries.** When a room is full the button reads "Ask about waitlist" and the message changes its first and last lines to ask for the waitlist (the rest of the template is unchanged). The inquiry is stored with `waitlist: true`.
7. **Further admins** are created by an existing admin from Admin → Users (`POST /admin/admins`). Admins cannot suspend themselves.
8. **Reports from admins are refused** (the access table shows "—" for admins); admins act on listings directly.
9. **Seekers' inquiries** are linked to their account when they are logged in. Owner names and the seeker's own name/phone are only attached when available.

## Technical

10. **Lowest active room rent** is denormalised onto the property (`min_rent`, plus `room_categories`, bed totals and `min_stay_months`) and recomputed on every room change. This makes rent filters, price sorting and the duration filter simple indexed queries.
11. **Duration filter** matches properties with at least one active room whose minimum stay is ≤ the chosen duration.
12. **Locality search** tries to geocode the locality (Nominatim, cached in memory). On success it becomes a radius search (default 10 km) with distances and a distance sort; on failure it falls back to a text match on the locality field. Text search (`q`) is a prefix full-text search over name, locality and city (`tsvector`, so "kora" finds Koramangala), plus a substring match on name and locality. Distance uses Postgres `earthdistance` with a GiST index.
13. **Visibility rule as a database view.** `public_properties` joins properties with their owner and owner profile and applies all five conditions. Every public query (search, featured, detail, suggestions, favourites, inquiries, reports) selects from it, so the rule cannot be forgotten in one place.
14. **WhatsApp number on the detail page.** The number must reach the browser to build the `wa.me` link synchronously (opening a tab after an `await` gets blocked as a popup). It is sent base64-encoded as `contactToken` and never rendered as text. The inquiry is logged fire-and-forget after the tab opens.
15. **Server recomputes the estimate** for each inquiry with the shared `calculateEstimate`; any client-sent total is ignored.
16. **Move-in date validation** on the server allows one day of slack before "today" (UTC) so seekers in IST aren't rejected around midnight.
17. **Logout** bumps the user's `token_version`, which invalidates all refresh tokens for that user (logout everywhere). Password changes and suspensions do the same. Access tokens are also re-checked against the user's status on every request.
18. **Refresh cookie** is scoped to `/api/v1/auth`, `SameSite=Lax` by default and `Secure` in production.
19. **Image ownership.** The API creates each Supabase signed upload URL itself, for a random file name inside `owners/<ownerId>/`, so an owner can only upload into their own folder. The server only accepts images whose path is in that folder and whose URL is the bucket's public URL for that path. Images already on the listing are accepted unchanged on edit. The bucket only takes JPEG, PNG and WebP up to 5 MB. Without Supabase keys, a dev-only local upload endpoint stores files under `server/uploads/owners/<ownerId>` after checking the file's magic bytes.
20. **Sample images** are bundled SVG illustrations in `client/public/seed`, so the demo works with no image hosting. Their `publicId` starts with `seed/` and they are never deleted from storage.
21. **Admin login is a separate endpoint** (`/admin/auth/login`) that rejects non-admins, and the main login rejects admins so they always use the admin panel.
22. **Map adapter.** Pages import `MapView` and `PinPicker` from `client/src/components/map/index.jsx`; the Leaflet implementation is lazy-loaded. A Google Maps version only needs a file exporting the same two components.
23. **Phone numbers** are normalised to E.164 with India as the default country, accepting `98765 43210`, `09876543210`, `919876543210` and `+91…`. Only Indian mobile numbers (starting 6–9) are accepted.
24. **Rate limits:** login 5 per 15 min per IP + email; registration 10/hour/IP; inquiries 10/hour/IP; reports 5/hour/IP; geocoding 30/min/IP. Counters live in a `rate_limits` table, because Cloudflare runs many short-lived copies of the API that share no memory. Tests disable them with `DISABLE_RATE_LIMIT=true`.
25. **Supabase + Cloudflare Pages** (chosen by the project owner, replacing the first MongoDB/Express/Render version, which stays on the `main` branch until this branch is merged). The API is a Pages Function on the same domain as the site, so cookies are first-party and CORS stays strict.
26. **Supabase Auth behind the API.** The browser never calls Supabase directly. The API creates users and checks passwords through Supabase Auth with the service role key, then issues its own short access token and httpOnly refresh cookie. This keeps one session model for all three areas, keeps bcrypt off Cloudflare's CPU-limited runtime, and lets suspensions and logout revoke sessions instead of waiting for a Supabase token to expire. `users.id` equals the Supabase auth user id.
27. **Row Level Security on, no policies.** Supabase exposes every table through its REST API by default; with RLS enabled and no policies (and grants revoked from `anon`/`authenticated`), the anon key can read nothing. All access goes through the API's database connection.
28. **One database connection per request on Cloudflare**, through Supabase's transaction pooler (prepared statements off). Connections can't be reused across requests on Workers; the pooler makes the per-request connect cheap.
29. **Local providers for development and tests.** `AUTH_PROVIDER=local` stores bcrypt hashes in `local_credentials`; `STORAGE_PROVIDER=local` writes files to disk. Both are chosen automatically when Supabase keys are absent, and the tests use them against a throwaway Postgres database.
30. **No in-memory demo mode.** The MongoDB version had `npm run demo`; there is no equivalent for Postgres with the extensions we need, so local development uses a Supabase project or a local Postgres.

## Not built (non-goals in the spec)

Payments, in-app chat, automatic booking confirmation or availability changes, WhatsApp Business API/SMS/email, reviews, native apps, multiple languages.
