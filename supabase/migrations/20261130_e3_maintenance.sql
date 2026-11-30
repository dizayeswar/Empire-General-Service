-- EGS — E3 Maintenance schema
-- E3 has 4 towers (T2, T3, T4, T5), each Ground + 22 floors.
-- Sections: painter, carpenter, electrical, plumber (checked per tower + floor) and mechanical (per tower, daily except Friday).
--   e3m_checks   : one saved checklist = one section + tower + floor + day. Items are kept in a jsonb list:
--                  [{ key, label, status: good|fixed|problem, note, photos: [url] }]
--   e3m_problems : "problem, can't fix now" items. Open until the item is checked Good/Fixed again or its task is done.
--   e3m_tasks    : jobs the engineer sends from the portal to a section; a technician closes it with a photo.

begin;

create table if not exists public.e3m_checks (
  id text primary key default gen_random_uuid()::text,
  section text not null,                          -- painter / carpenter / electrical / plumber / mechanical
  tower text not null,                            -- T2 / T3 / T4 / T5
  floor text not null default '',                 -- G, 1..22; '' for mechanical
  check_day date not null,                        -- Baghdad date
  items jsonb not null default '[]'::jsonb,
  good_count int not null default 0,
  fixed_count int not null default 0,
  problem_count int not null default 0,
  checked_by text not null default '',
  created_at timestamptz not null default now(),
  updated_by text not null default '',
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  deleted_by text not null default ''
);
create index if not exists e3m_checks_day_idx on public.e3m_checks(check_day desc);
create unique index if not exists e3m_checks_one_per_day
  on public.e3m_checks(section, tower, floor, check_day) where deleted_at is null;

create table if not exists public.e3m_problems (
  id text primary key default gen_random_uuid()::text,
  num bigint not null default 0,                  -- shown as P-001
  section text not null,
  tower text not null,
  floor text not null default '',
  item_key text not null,
  item_label text not null default '',
  note text not null default '',
  photos jsonb not null default '[]'::jsonb,
  found_on date not null default current_date,
  found_by text not null default '',
  status text not null default 'open',            -- open / fixed
  task_id text,
  fixed_at timestamptz,
  fixed_by text not null default '',
  fixed_how text not null default '',             -- checklist / task / portal
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  deleted_by text not null default ''
);
create index if not exists e3m_problems_status_idx on public.e3m_problems(status);

create table if not exists public.e3m_tasks (
  id text primary key default gen_random_uuid()::text,
  num bigint not null default 0,                  -- shown as T-001
  section text not null,
  tower text not null,
  floor text not null default '',
  location text not null default '',
  description text not null default '',
  priority text not null default 'normal',        -- urgent / high / normal / low
  photos jsonb not null default '[]'::jsonb,      -- sent with the task
  problem_id text,
  status text not null default 'open',            -- open / done / cancelled
  done_by text not null default '',
  done_at timestamptz,
  done_note text not null default '',
  done_photos jsonb not null default '[]'::jsonb,
  created_by text not null default '',
  created_at timestamptz not null default now(),
  updated_by text not null default '',
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  deleted_by text not null default ''
);
create index if not exists e3m_tasks_status_idx on public.e3m_tasks(status);

alter table public.e3m_checks enable row level security;
alter table public.e3m_problems enable row level security;
alter table public.e3m_tasks enable row level security;

commit;
