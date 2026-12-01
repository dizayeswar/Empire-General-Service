-- EGS — E3 Maintenance alert phones
-- Every phone that tapped "Allow" on the E3 Maintenance page (one row per phone, many phones per account).
-- Separate from worker_push_tokens (HR's list, one phone per account), which does not change.
create table if not exists public.e3m_push_tokens (
  endpoint text primary key,                 -- the phone's push address (unique per phone + browser)
  username text not null,                    -- account signed in on that phone when it allowed alerts
  subscription text not null,                -- full web-push subscription (JSON)
  updated_at timestamptz not null default now()
);
create index if not exists e3m_push_tokens_username on public.e3m_push_tokens(username);
alter table public.e3m_push_tokens enable row level security;
