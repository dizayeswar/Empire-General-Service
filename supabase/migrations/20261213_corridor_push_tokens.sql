-- EGS — corridor penalties alert phones
-- Every phone or PC where an invoice user tapped "Allow" on the Corridor Penalties page
-- (one row per device, many devices per account). HR's and E3's alert lists do not change.
create table if not exists public.corridor_push_tokens (
  endpoint text primary key,                 -- the device's push address (unique per device + browser)
  username text not null,                    -- account signed in on that device when it allowed alerts
  subscription text not null,                -- full web-push subscription (JSON)
  updated_at timestamptz not null default now()
);
create index if not exists corridor_push_tokens_username on public.corridor_push_tokens(username);
alter table public.corridor_push_tokens enable row level security;

select count(*) as alert_devices from public.corridor_push_tokens;
