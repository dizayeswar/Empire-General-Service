-- EGS — E3 employee codes on accounts
-- Each login account can carry the person's E3 employee code (from HR → Employees, E3 list).
-- HR (E3) then knows which account is which person by code instead of guessing from the username:
-- which leave papers a line manager receives, whose signature goes on a paper, the leave calendar.
-- Empty = not set (every account at first; E2 keeps working by name until E2 codes are added later).
alter table public.users add column if not exists emp_code_e3 text not null default '';
-- One account per code.
create unique index if not exists users_emp_code_e3_unique on public.users(emp_code_e3) where emp_code_e3 <> '';
