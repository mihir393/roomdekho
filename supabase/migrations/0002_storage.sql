-- Supabase Storage bucket for listing photos (run in the Supabase SQL editor, or via `supabase db push`).
-- Public read; uploads only through signed upload URLs issued by the API (service role), JPEG/PNG/WebP up to 5 MB.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('listing-images', 'listing-images', true, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update set public = excluded.public, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;
