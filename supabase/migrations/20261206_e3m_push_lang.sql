-- EGS — E3 Maintenance alert language
-- Each alert phone keeps the language its E3 Maintenance page is set to (en / ckb / ar),
-- so task alerts reach it in that language.
alter table public.e3m_push_tokens add column if not exists lang text not null default 'en';
