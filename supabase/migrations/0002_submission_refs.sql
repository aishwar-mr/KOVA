-- Approved readings are saved once per reference (re-approving or re-importing does not duplicate).
alter table public.submissions add column ref text;
create unique index submissions_kind_ref on public.submissions (kind, ref);
