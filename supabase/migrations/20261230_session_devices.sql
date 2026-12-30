-- EGS — login devices
-- Users page: which device each login is on, when it logged in and when it was last used.
alter table public.sessions add column if not exists device_kind text not null default '';
alter table public.sessions add column if not exists device_label text not null default '';
alter table public.sessions add column if not exists login_at bigint not null default 0;
alter table public.sessions add column if not exists last_seen bigint not null default 0;
