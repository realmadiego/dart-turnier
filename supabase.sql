-- Einmal im SQL-Editor von Supabase ausführen. Mehrfaches Ausführen schadet nicht.

create table if not exists public.turnier (
  id text primary key,
  stand jsonb not null default '{}'::jsonb check (pg_column_size(stand) < 500000),
  version bigint not null default 1
);

-- Wer hier steht, darf Resultate eintragen. Eine Anmeldung allein genügt nicht.
create table if not exists public.leitung (
  user_id uuid primary key references auth.users (id) on delete cascade
);

-- Die Version zählt der Server, damit jedes Gerät jede Änderung bemerkt
create or replace function public.turnier_version() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.version := old.version + 1;
  return new;
end $$;
drop trigger if exists turnier_version on public.turnier;
create trigger turnier_version before update on public.turnier
  for each row execute function public.turnier_version();

alter table public.turnier enable row level security;
alter table public.leitung enable row level security;

revoke all on public.turnier, public.leitung from anon, authenticated;
grant select on public.turnier to anon, authenticated;
grant update (stand) on public.turnier to authenticated;
grant select on public.leitung to authenticated;

drop policy if exists "Alle lesen" on public.turnier;
create policy "Alle lesen" on public.turnier for select to anon, authenticated using (true);

drop policy if exists "Eigener Eintrag" on public.leitung;
create policy "Eigener Eintrag" on public.leitung for select to authenticated
  using (user_id = (select auth.uid()));

drop policy if exists "Leitung schreibt" on public.turnier;
create policy "Leitung schreibt" on public.turnier for update to authenticated
  using (exists (select 1 from public.leitung l where l.user_id = (select auth.uid())))
  with check (exists (select 1 from public.leitung l where l.user_id = (select auth.uid())));

insert into public.turnier (id) values ('aktuell') on conflict (id) do nothing;
-- Platz für Logo oder Bild des Turniers
insert into public.turnier (id) values ('logo') on conflict (id) do nothing;
