-- EGS — E3 Maintenance voice notes
-- Voice notes (audio file links) next to the written notes.
--   Checklist items keep theirs inside e3m_checks.items (jsonb, key "voice"), so that table does not change.
--   e3m_problems.voice      : voice note of the checklist item that opened the problem
--   e3m_tasks.voice         : voice note sent with the task ("What needs to be done")
--   e3m_tasks.done_voice    : voice note the technician left when finishing the job
alter table public.e3m_problems add column if not exists voice text not null default '';
alter table public.e3m_tasks add column if not exists voice text not null default '';
alter table public.e3m_tasks add column if not exists done_voice text not null default '';
