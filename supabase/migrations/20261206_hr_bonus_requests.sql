-- EGS — HR bonus requests
-- A line manager (for their own employees) or HR staff (for anyone) asks for a bonus for one employee:
-- amount + currency (IQD or USD) + optional reason. The request goes to the director, who can
-- approve it, reject it, or change the amount and approve. The director's decision is final.
--   status: pending_director → approved | rejected      (cancelled = the requester took it back while pending)
--   amount_requested stays as asked; amount_approved is what the director approved (may differ).
-- E2 and E3 are kept apart by the company column, like hr_leave_requests.
-- Read and written only through empire-api (service role); RLS on with no policies = no direct access.

begin;

create table if not exists public.hr_bonus_requests (
  id text primary key default gen_random_uuid()::text,
  num bigint not null default 0,                        -- shown as B-001, counted per company
  company text not null default 'E2',                   -- E2 / E3
  emp_code text not null,
  emp_name text not null default '',
  emp_job text not null default '',
  emp_department text not null default '',
  amount_requested numeric(14,2) not null check (amount_requested > 0),
  amount_approved numeric(14,2),
  currency text not null default 'IQD' check (currency in ('IQD', 'USD')),
  reason text not null default '',
  status text not null default 'pending_director'
    check (status in ('pending_director', 'approved', 'rejected', 'cancelled')),
  requested_by text not null default '',                -- username
  requested_by_name text not null default '',
  requested_as text not null default 'line',            -- line / hr
  director_by text not null default '',                 -- username
  director_name text not null default '',
  director_note text not null default '',
  decided_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists hr_bonus_company_status_idx on public.hr_bonus_requests(company, status);
create index if not exists hr_bonus_company_created_idx on public.hr_bonus_requests(company, created_at desc);
create index if not exists hr_bonus_requested_by_idx on public.hr_bonus_requests(requested_by);

alter table public.hr_bonus_requests enable row level security;

commit;
