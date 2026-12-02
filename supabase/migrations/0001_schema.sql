-- RoomDekho schema for Supabase Postgres.
-- The API (Cloudflare Pages Functions) connects with the database connection string.
-- Row Level Security is enabled with NO policies on every table, so the public anon key
-- cannot read or write anything through Supabase's REST API. Only the API can.

create extension if not exists citext;
create extension if not exists cube;
create extension if not exists earthdistance;
create extension if not exists pg_trgm;

-- ---------- helpers ----------
create or replace function set_updated_at() returns trigger language plpgsql as $$
begin new.updated_at = now(); return new; end $$;

-- ---------- users ----------
-- id matches auth.users.id when Supabase Auth is used.
create table if not exists users (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 80),
  email citext not null unique,
  phone text,
  role text not null default 'seeker' check (role in ('seeker', 'owner', 'admin')),
  status text not null default 'active' check (status in ('active', 'suspended')),
  last_login_at timestamptz,
  token_version int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists users_role_idx on users (role);
create index if not exists users_status_idx on users (status);

-- Password hashes for the built-in auth provider (local dev and tests). Unused with Supabase Auth.
create table if not exists local_credentials (
  user_id uuid primary key references users (id) on delete cascade,
  password_hash text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists owner_profiles (
  user_id uuid primary key references users (id) on delete cascade,
  whatsapp_number text not null check (whatsapp_number ~ '^\+[1-9][0-9]{7,14}$'),
  verification_status text not null default 'pending' check (verification_status in ('pending', 'approved', 'rejected')),
  rejection_reason text,
  reviewed_by uuid references users (id) on delete set null,
  reviewed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists owner_profiles_status_idx on owner_profiles (verification_status);

-- ---------- properties ----------
create table if not exists properties (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references users (id) on delete cascade,
  name text not null check (char_length(name) between 3 and 120),
  slug text not null unique,
  description text not null default '' check (char_length(description) <= 5000),
  address_line1 text not null,
  locality text not null,
  city text not null,
  state text not null,
  pincode text not null check (pincode ~ '^[0-9]{6}$'),
  lat double precision not null check (lat between -90 and 90),
  lng double precision not null check (lng between -180 and 180),
  gender_preference text not null check (gender_preference in ('boys', 'girls', 'co-living')),
  amenities text[] not null default '{}',
  house_rules text[] not null default '{}',
  additional_charges jsonb not null default '[]',  -- [{label, amount, frequency: one_time|monthly}]
  images jsonb not null default '[]',              -- [{url, publicId}], max 15
  is_published boolean not null default false,
  verification_status text not null default 'pending' check (verification_status in ('pending', 'approved', 'rejected')),
  rejection_reason text,
  submitted_at timestamptz,                         -- null = draft
  is_removed boolean not null default false,
  removed_reason text,
  view_count int not null default 0,
  inquiry_count int not null default 0,
  -- denormalised from active room types (filters and price sort)
  min_rent int,
  room_categories text[] not null default '{}',
  total_beds int not null default 0,
  available_beds int not null default 0,
  min_stay_months int,
  search tsvector generated always as (
    setweight(to_tsvector('simple', coalesce(name, '')), 'A') ||
    setweight(to_tsvector('simple', coalesce(locality, '')), 'B') ||
    setweight(to_tsvector('simple', coalesce(city, '')), 'C')
  ) stored,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint images_max check (jsonb_array_length(images) <= 15)
);
create index if not exists properties_owner_idx on properties (owner_id);
create index if not exists properties_visibility_idx on properties (verification_status, is_published, is_removed);
create index if not exists properties_geo_idx on properties using gist (ll_to_earth(lat, lng));
create index if not exists properties_search_idx on properties using gin (search);
create index if not exists properties_city_idx on properties (lower(city));
create index if not exists properties_min_rent_idx on properties (min_rent);

create table if not exists room_types (
  id uuid primary key default gen_random_uuid(),
  property_id uuid not null references properties (id) on delete cascade,
  category text not null check (category in ('single', 'double', 'triple', 'private')),
  title text not null check (char_length(title) between 2 and 80),
  rent_per_month int not null check (rent_per_month between 500 and 200000),
  security_deposit int not null default 0 check (security_deposit between 0 and 500000),
  min_duration_months int not null default 1 check (min_duration_months between 1 and 12),
  total_beds int not null check (total_beds >= 0),
  available_beds int not null check (available_beds >= 0),
  amenities text[] not null default '{}',
  images jsonb not null default '[]',
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint beds_valid check (available_beds <= total_beds),
  constraint room_images_max check (jsonb_array_length(images) <= 10)
);
create index if not exists room_types_property_idx on room_types (property_id);

create table if not exists favorites (
  user_id uuid not null references users (id) on delete cascade,
  property_id uuid not null references properties (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, property_id)
);

create table if not exists inquiries (
  id uuid primary key default gen_random_uuid(),
  property_id uuid not null references properties (id) on delete cascade,
  room_type_id uuid references room_types (id) on delete set null,
  owner_id uuid not null references users (id) on delete cascade,
  seeker_id uuid references users (id) on delete set null,
  seeker_name text,
  seeker_phone text,
  move_in_date date not null,
  duration_months int not null,
  rent_per_month int not null,
  estimated_total int not null,
  channel text not null default 'whatsapp' check (channel = 'whatsapp'),
  waitlist boolean not null default false,
  status text not null default 'new' check (status in ('new', 'contacted', 'confirmed', 'closed')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists inquiries_owner_idx on inquiries (owner_id, created_at desc);
create index if not exists inquiries_seeker_idx on inquiries (seeker_id);
create index if not exists inquiries_property_idx on inquiries (property_id, created_at);

create table if not exists reports (
  id uuid primary key default gen_random_uuid(),
  property_id uuid not null references properties (id) on delete cascade,
  reporter_id uuid references users (id) on delete set null,
  reporter_email text,
  reason text not null check (reason in ('fake_listing', 'misleading_info', 'wrong_price', 'inappropriate_content', 'other')),
  details text not null default '' check (char_length(details) <= 1000),
  status text not null default 'open' check (status in ('open', 'reviewed', 'action_taken', 'dismissed')),
  admin_note text,
  resolved_by uuid references users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists reports_status_idx on reports (status, created_at desc);

create table if not exists activity_logs (
  id uuid primary key default gen_random_uuid(),
  actor_id uuid references users (id) on delete set null,
  action text not null,
  target_type text,
  target_id uuid,
  meta jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists activity_logs_created_idx on activity_logs (created_at desc);
create index if not exists activity_logs_action_idx on activity_logs (action);

create table if not exists property_views (
  property_id uuid not null references properties (id) on delete cascade,
  day date not null,
  count int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (property_id, day)
);

-- Fixed-window rate limiting shared by all Worker instances.
create table if not exists rate_limits (
  key text primary key,
  window_start timestamptz not null,
  count int not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- updated_at triggers
do $$
declare t text;
begin
  foreach t in array array['users','local_credentials','owner_profiles','properties','room_types','inquiries','reports','activity_logs','property_views','rate_limits'] loop
    execute format('drop trigger if exists %I_updated_at on %I', t, t);
    execute format('create trigger %I_updated_at before update on %I for each row execute function set_updated_at()', t, t);
  end loop;
end $$;

-- ---------- THE public visibility rule (spec section 6) ----------
-- Every public read goes through this view.
create or replace view public_properties as
select p.*
from properties p
join users u on u.id = p.owner_id
join owner_profiles op on op.user_id = p.owner_id
where p.verification_status = 'approved'
  and p.is_published = true
  and p.is_removed = false
  and u.status = 'active'
  and op.verification_status = 'approved';

-- ---------- lock down Supabase's auto REST API ----------
do $$
declare t text;
begin
  foreach t in array array['users','local_credentials','owner_profiles','properties','room_types','favorites','inquiries','reports','activity_logs','property_views','rate_limits'] loop
    execute format('alter table %I enable row level security', t);
  end loop;
end $$;
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    revoke all on all tables in schema public from anon, authenticated;
    revoke all on public_properties from anon, authenticated;
  end if;
end $$;
