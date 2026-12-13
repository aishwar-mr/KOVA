-- Living passport: what happens to one mattress after it leaves the plant (Psarommatis & May, 2026).
-- No location and no personal data: anyone holding the serial (it is on the QR label) can read the record.
create table public.unit_events (
  id bigint generated always as identity primary key,
  serial text not null,
  type text not null check (type in ('sold', 'repaired', 'part_replaced', 'owner_changed', 'collected', 'recycled')),
  at date not null,
  note text check (char_length(note) <= 200),
  created_by uuid references auth.users,
  created_at timestamptz not null default now()
);
create index on public.unit_events (serial, at);

alter table public.unit_events enable row level security;
create policy "public history" on public.unit_events for select to anon, authenticated using (true);
-- no insert/update/delete policies: events are added through the edge function (admin or operator).
