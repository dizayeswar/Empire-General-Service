-- EGS — E2 employee codes on accounts
-- Same as emp_code_e3 (20261202), for the E2 list: each login account can carry the person's E2 employee code
-- (from HR → Employees, E2 list). HR (E2) then knows which account is which person by code instead of guessing
-- from the username (e.g. hersh.adnan.abdulrahman vs Adnan Abdulrahman): which leave papers a line manager
-- receives, whose signature goes on a paper, the leave calendar.
-- Empty = not set (every account at first; E2 keeps working by name until codes are saved in Admin → Users).
alter table public.users add column if not exists emp_code_e2 text not null default '';
-- One account per code.
create unique index if not exists users_emp_code_e2_unique on public.users(emp_code_e2) where emp_code_e2 <> '';
