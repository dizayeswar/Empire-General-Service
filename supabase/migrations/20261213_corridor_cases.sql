-- EGS — corridor penalties schema
-- Corridor Penalties: a cleaning supervisor reports trash / items / dirt in a corridor (photos + building + floor),
-- CCTV finds the apartment on the camera and attaches the clip, then the penalty invoice paper closes the case.

begin;

create table if not exists public.corridor_cases (
  id text primary key,                        -- made by the phone, so a retry never saves the same report twice
  num bigint not null default 0,
  project text not null default '',           -- ra / ww / wd / es
  building text not null default '',          -- second part of the apartment code, e.g. A1
  floor text not null default '',             -- third part, e.g. G or 4
  reported_apartment text not null default '',-- what the supervisor thinks (optional)
  problem text not null default '',           -- trash / items / dirty
  note text not null default '',
  photos jsonb not null default '[]'::jsonb,  -- paths in the private bucket corridor-private
  status text not null default 'new',         -- new / seen / confirmed / no_proof / closed
  reported_by text not null default '',
  created_at timestamptz not null default now(),
  seen_by text not null default '',
  seen_at timestamptz,
  apartment_code text not null default '',    -- confirmed by CCTV
  video_path text not null default '',
  cctv_note text not null default '',
  cctv_by text not null default '',
  cctv_at timestamptz,
  amount_iqd bigint not null default 0,
  invoice_path text not null default '',
  closed_by text not null default '',
  closed_at timestamptz,
  deleted_at timestamptz,
  deleted_by text not null default '',
  constraint corridor_cases_status_chk check (status in ('new','seen','confirmed','no_proof','closed'))
);
create index if not exists corridor_cases_status_idx on public.corridor_cases(status, created_at desc);
create index if not exists corridor_cases_reporter_idx on public.corridor_cases(reported_by, created_at desc);
create index if not exists corridor_cases_apartment_idx on public.corridor_cases(apartment_code);

-- Only empire-api can read or write; the browser never touches this table directly.
alter table public.corridor_cases enable row level security;

-- Private bucket: photos, CCTV clips and invoices open only with short links from empire-api. 50 MB per file.
insert into storage.buckets (id, name, public, file_size_limit)
values ('corridor-private', 'corridor-private', false, 52428800)
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit;

commit;

select id, public, file_size_limit from storage.buckets where id = 'corridor-private';
