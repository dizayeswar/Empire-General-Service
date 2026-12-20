-- EGS — E3 Maintenance task offices
-- Offices a task is for, on each of its floors: "1,3" (every floor has offices 1-7). Empty = no office chosen.
alter table public.e3m_tasks add column if not exists offices text not null default '';
