-- Operator entries wait here for the admin, so approval works across browsers and devices.
alter table public.submissions add column status text not null default 'approved' check (status in ('pending', 'approved', 'rejected'));
alter table public.submissions add column submitted_by text;   -- email prefix; null for imports and file uploads
