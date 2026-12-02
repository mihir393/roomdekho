# Decisions

Choices made where the spec was ambiguous or left room. Each one is the simplest reasonable option; change them if they don't match your intent.

## Product

1. **Platform name is RoomDekho** (requested by the project owner). It is used in the UI and in the WhatsApp message template (`PLATFORM_NAME` in `shared/src/constants.js`).
2. **Draft vs. pending.** A new property starts as a **Draft** (`submittedAt` empty) so half-finished listings don't land in the admin queue. The owner submits it from the last step of the form, which requires at least one photo and one active room type. Material edits to an approved listing re-submit it automatically.
3. **Publishing is independent of approval.** Owners may toggle Publish while a listing is pending; it only becomes public once both are true (spec section 6).
4. **Owners can't edit listings an admin removed.** They can still see them, with the reason.
5. **"Popular" ranking** = inquiries × 3 + page views over the last 30 days (inquiries are rarer and stronger intent). Views are counted per day in a small `PropertyView` collection. If fewer than 8 listings have activity, the section is topped up with the most-viewed overall, so it is never empty.
6. **Waitlist inquiries.** When a room is full the button reads "Ask about waitlist" and the message changes its first and last lines to ask for the waitlist (the rest of the template is unchanged). The inquiry is stored with `waitlist: true`.
7. **Further admins** are created by an existing admin from Admin → Users (`POST /admin/admins`). Admins cannot suspend themselves.
8. **Reports from admins are refused** (the access table shows "—" for admins); admins act on listings directly.
9. **Seekers' inquiries** are linked to their account when they are logged in. Owner names and the seeker's own name/phone are only attached when available.

## Technical

10. **Lowest active room rent** is denormalised onto the property (`minRent`, plus `roomCategories`, bed totals and `minStayMonths`) and recomputed on every room change. This makes rent filters, price sorting and the duration filter simple indexed queries.
11. **Duration filter** matches properties with at least one active room whose minimum stay is ≤ the chosen duration.
12. **Locality search** tries to geocode the locality (Nominatim, cached in memory). On success it becomes a radius search (default 10 km) with distances and a distance sort; on failure it falls back to a text match on the locality field. Text search (`q`) uses the MongoDB text index, or a regex when combined with a location (MongoDB can't combine `$text` with `$geoNear`).
13. **Visibility helper** resolves eligible owners (active + approved) to an id list and filters properties by `ownerId $in`. Simple and fast at marketplace scale; swap for a denormalised `ownerEligible` flag if owner counts grow very large.
14. **WhatsApp number on the detail page.** The number must reach the browser to build the `wa.me` link synchronously (opening a tab after an `await` gets blocked as a popup). It is sent base64-encoded as `contactToken` and never rendered as text. The inquiry is logged fire-and-forget after the tab opens.
15. **Server recomputes the estimate** for each inquiry with the shared `calculateEstimate`; any client-sent total is ignored.
16. **Move-in date validation** on the server allows one day of slack before "today" (UTC) so seekers in IST aren't rejected around midnight.
17. **Logout** bumps the user's `tokenVersion`, which invalidates all refresh tokens for that user (logout everywhere). Password changes and suspensions do the same. Access tokens are also re-checked against the user's status on every request.
18. **Refresh cookie** is scoped to `/api/v1/auth`, `SameSite=Lax` by default and `Secure` in production.
19. **Image ownership.** Cloudinary signatures fix the upload folder to `roomdekho/owners/<ownerId>`, and the server only accepts images whose `publicId` is in that folder and whose URL is on the configured Cloudinary cloud. Images already on the listing are accepted unchanged on edit. Without Cloudinary credentials, a dev-only local upload endpoint stores files under `server/uploads/owners/<ownerId>` after checking the file's magic bytes.
20. **Sample images** are bundled SVG illustrations in `client/public/seed`, so the demo works with no image hosting. Their `publicId` starts with `seed/` and they are never deleted from storage.
21. **Admin login is a separate endpoint** (`/admin/auth/login`) that rejects non-admins, and the main login rejects admins so they always use the admin panel.
22. **Map adapter.** Pages import `MapView` and `PinPicker` from `client/src/components/map/index.jsx`; the Leaflet implementation is lazy-loaded. A Google Maps version only needs a file exporting the same two components.
23. **Phone numbers** are normalised to E.164 with India as the default country, accepting `98765 43210`, `09876543210`, `919876543210` and `+91…`. Only Indian mobile numbers (starting 6–9) are accepted.
24. **Rate limits:** login 5 per 15 min per IP + email; registration 10/hour/IP; inquiries 10/hour/IP; reports 5/hour/IP; geocoding 30/min/IP. Tests disable them with `DISABLE_RATE_LIMIT=true`.
25. **Single-service deploy.** In production the API serves the built client, so cookies are first-party and CORS stays strict. A Render blueprint is included.

## Not built (non-goals in the spec)

Payments, in-app chat, automatic booking confirmation or availability changes, WhatsApp Business API/SMS/email, reviews, native apps, multiple languages.
