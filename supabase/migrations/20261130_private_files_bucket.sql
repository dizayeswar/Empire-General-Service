-- EGS — Private HR files bucket
-- A private storage bucket for HR files that must not be public (first: the 28 September leave scans).
-- No policies on purpose: only empire-api (service role) can read it, and it hands out 12-hour links
-- to logged-in HR users. Safe to run more than once.

insert into storage.buckets (id, name, public)
values ('hr-private', 'hr-private', false)
on conflict (id) do update set public = false;

select id, public from storage.buckets where id = 'hr-private';
