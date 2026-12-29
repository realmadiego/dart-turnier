-- Online-Anmeldung zu einem Turnier.
-- Einmal im SQL-Editor von Supabase ausführen, nach supabase.sql und supabase-turniere.sql.
-- Mehrfaches Ausführen schadet nicht. Turniere, Resultate und vorhandene Anmeldungen bleiben erhalten.
--
-- Die Einstellungen stehen im Stand des Turniers unter info:
--   an '1' offen, anmax Plätze, anbis letzter Tag, anmail und antel '1' Pflichtfeld, anfrage eigene Frage

create table if not exists public.anmeldung (
  nr bigint generated always as identity primary key,
  turnier text not null references public.turnier (id) on delete cascade,
  vorname text not null,
  nachname text not null,
  mail text not null default '',
  tel text not null default '',
  antwort text not null default '',
  am timestamptz not null default now()
);
create index if not exists anmeldung_turnier on public.anmeldung (turnier);
-- Niemand liest oder schreibt die Tabelle direkt, nur die Funktionen unten
alter table public.anmeldung enable row level security;
revoke all on public.anmeldung from anon, authenticated;

-- Wird das erste Turnier unter «Verwalten» geleert, gehen auch seine Anmeldungen. Bei den anderen löscht sie die Tabelle selbst
create or replace function public.anmeldung_leeren() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  delete from public.anmeldung a where a.turnier = new.id;
  return null;
end $$;
drop trigger if exists anmeldung_leeren on public.turnier;
create trigger anmeldung_leeren after update on public.turnier for each row when (new.stand = '{}'::jsonb) execute function public.anmeldung_leeren();

-- Ist die Anmeldung offen und wie viele Plätze sind frei? Verrät keine Namen. Löscht nebenbei Anmeldungen nach zwölf Monaten
create or replace function public.anmeldung_stand(welches text) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare s jsonb; i jsonb; plaetze int := 64; n int;
begin
  delete from public.anmeldung a where a.am < now() - interval '12 months';
  select t.stand into s from public.turnier t where t.id = welches and (t.id = 'aktuell' or t.id like 't-%');
  i := coalesce(s->'info', '{}');
  if i->>'anmax' ~ '^\d{1,2}$' then plaetze := least(greatest((i->>'anmax')::int, 1), 64); end if;
  select count(*) into n from public.anmeldung a where a.turnier = welches;
  return jsonb_build_object(
    'offen', coalesce(i->>'an' = '1' and coalesce(s->>'phase', 'setup') = 'setup'
      and (coalesce(i->>'anbis', '') !~ '^\d{4}-\d\d-\d\d$' or to_char(now() at time zone 'Europe/Zurich', 'YYYY-MM-DD') <= i->>'anbis'), false),
    'frei', greatest(plaetze - n, 0));
end $$;

-- Eine Person anmelden. Antwort: {ok} oder {grund: zu | voll | doppelt | oft | daten}
create or replace function public.anmeldung_neu(welches text, daten jsonb) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare kopf json := nullif(current_setting('request.headers', true), '')::json; ich text; anz int; st jsonb; i jsonb; v text; n text; m text; t text; f text;
begin
  -- Höchstens 60 Anmeldungen pro Stunde und Internetanschluss, gezählt wird mit einer Prüfsumme
  ich := md5(coalesce(kopf->>'cf-connecting-ip', 'unbekannt'));
  delete from public.codeversuche c where c.turnier like 'an:%' and c.ab < now() - interval '1 hour';
  insert into public.codeversuche as c (turnier, wer, n) values ('an:' || left(welches, 60), ich, 1)
    on conflict (turnier, wer) do update set n = c.n + 1 returning c.n into anz;
  if anz > 60 then return jsonb_build_object('grund', 'oft'); end if;
  -- Nacheinander, damit nie mehr Leute angemeldet sind als Plätze
  perform pg_advisory_xact_lock(hashtext('anmeldung ' || welches));
  st := public.anmeldung_stand(welches);
  if not (st->>'offen')::boolean then return jsonb_build_object('grund', 'zu'); end if;
  select coalesce(x.stand->'info', '{}') into i from public.turnier x where x.id = welches;
  -- Komma, Strichpunkt und Zeilenumbruch trennen in der Spielerliste die Namen
  v := btrim(regexp_replace(coalesce(daten->>'vorname', ''), '[[:cntrl:][:space:],;]+', ' ', 'g'));
  n := btrim(regexp_replace(coalesce(daten->>'nachname', ''), '[[:cntrl:][:space:],;]+', ' ', 'g'));
  m := case when i->>'anmail' = '1' then btrim(coalesce(daten->>'mail', '')) else '' end;
  t := case when i->>'antel' = '1' then btrim(coalesce(daten->>'tel', '')) else '' end;
  f := case when coalesce(i->>'anfrage', '') <> '' then left(btrim(regexp_replace(coalesce(daten->>'antwort', ''), '[[:cntrl:][:space:]]+', ' ', 'g')), 200) else '' end;
  if length(v) not between 1 and 40 or length(n) not between 1 and 40
     or (i->>'anmail' = '1' and (length(m) > 120 or m !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$'))
     or (i->>'antel' = '1' and t !~ '^[+0-9][0-9 ()/.-]{5,24}$') then return jsonb_build_object('grund', 'daten'); end if;
  if exists (select 1 from public.anmeldung a where a.turnier = welches and lower(a.vorname) = lower(v) and lower(a.nachname) = lower(n)) then return jsonb_build_object('grund', 'doppelt'); end if;
  if (st->>'frei')::int < 1 then return jsonb_build_object('grund', 'voll'); end if;
  insert into public.anmeldung (turnier, vorname, nachname, mail, tel, antwort) values (welches, v, n, m, t, f);
  return jsonb_build_object('ok', true);
end $$;

-- Liste für die Leitung dieses Turniers
create or replace function public.anmeldung_liste(welches text, geheim text default null) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.ist_betreiber() and not public.leitung_stimmt(welches, geheim) then raise sqlstate 'PT403' using message = 'Kein Zugang'; end if;
  return (select coalesce(jsonb_agg(jsonb_build_object('nr', a.nr, 'v', a.vorname, 'n', a.nachname, 'mail', a.mail, 'tel', a.tel, 'antwort', a.antwort, 'am', a.am) order by a.nr), '[]')
    from public.anmeldung a where a.turnier = welches);
end $$;
-- Eine Anmeldung löschen, ohne Nummer alle dieses Turniers
create or replace function public.anmeldung_weg(welches text, geheim text default null, welche bigint default null) returns void
language plpgsql volatile security definer set search_path = '' as $$
begin
  if not public.ist_betreiber() and not public.leitung_stimmt(welches, geheim) then raise sqlstate 'PT403' using message = 'Kein Zugang'; end if;
  delete from public.anmeldung a where a.turnier = welches and (welche is null or a.nr = welche);
end $$;

revoke all on function public.anmeldung_leeren(), public.anmeldung_stand(text), public.anmeldung_neu(text, jsonb), public.anmeldung_liste(text, text), public.anmeldung_weg(text, text, bigint) from public, anon, authenticated;
grant execute on function public.anmeldung_stand(text), public.anmeldung_neu(text, jsonb), public.anmeldung_liste(text, text), public.anmeldung_weg(text, text, bigint) to anon, authenticated;
notify pgrst, 'reload schema';
