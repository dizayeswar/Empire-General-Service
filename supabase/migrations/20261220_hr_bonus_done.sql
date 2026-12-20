-- EGS — HR bonus: done (paid) folder
-- HR staff / admin press "Mark as done" on an approved bonus once it has been paid; it moves to the
-- Done (paid) folder on the Bonus tab. "Move back" clears these three columns again.
-- done_at empty = not paid yet. Only approved requests can be marked done (checked in empire-api).

begin;

alter table public.hr_bonus_requests add column if not exists done_at timestamptz;
alter table public.hr_bonus_requests add column if not exists done_by text not null default '';      -- username
alter table public.hr_bonus_requests add column if not exists done_by_name text not null default '';

commit;
