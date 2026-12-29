-- Mehrere Turniere, Zugang für Veranstalter, Turnier-Code für Spieler und Sponsoren.
-- Einmal im SQL-Editor von Supabase ausführen, nach supabase.sql und vor supabase-push.sql.
-- Mehrfaches Ausführen schadet nicht. Das bestehende Turnier, sein Code und seine Angaben bleiben erhalten.
--
-- Zeilen in public.turnier:
--   aktuell, logo, sponsoren              das erste Turnier
--   t-NAME, logo-NAME, sponsoren-NAME     jedes weitere Turnier
--   seite                                 Angaben für das Impressum

insert into public.turnier (id) values ('aktuell'), ('logo'), ('sponsoren') on conflict (id) do nothing;
insert into public.turnier (id, stand)
  select 'seite', coalesce(jsonb_object_agg(e.key, e.value) filter (where e.key in ('bname', 'bstr', 'bort', 'bmail')), '{}')
  from public.turnier t left join lateral jsonb_each(coalesce(t.stand->'info', '{}')) e on true where t.id = 'aktuell'
  on conflict (id) do nothing;

-- Pro Turnier ein geheimer Schlüssel für den Veranstalter und auf Wunsch ein Code für die Spieler.
-- Niemand liest diese Tabelle direkt, nur die Funktionen unten.
create table if not exists public.zugang (
  turnier text primary key references public.turnier (id) on delete cascade,
  schluessel text not null default replace(gen_random_uuid()::text, '-', ''),
  code text check (code ~ '^[A-Z]{3}[0-9]$')
);
alter table public.zugang enable row level security;
revoke all on public.zugang from anon, authenticated;
insert into public.zugang (turnier) values ('aktuell') on conflict (turnier) do nothing;

-- Umzug aus der früheren Fassung mit nur einem Turnier
do $$ begin
  if to_regclass('public.turniercode') is not null then
    update public.zugang z set code = c.code from public.turniercode c where z.turnier = 'aktuell' and c.code ~ '^[A-Z]{3}[0-9]$';
    drop table public.turniercode;
  end if;
end $$;
drop function if exists public.versuche_leeren();
drop function if exists public.spieler_speichert(text, bigint, jsonb);
drop function if exists public.code_stimmt(text);
drop function if exists public.code_aktiv();

-- Falsche Versuche pro Turnier und Internetanschluss (nur als Prüfsumme gespeichert), damit niemand den kurzen Code durchprobiert
drop table if exists public.codeversuche;
create table public.codeversuche (
  turnier text not null,
  wer text not null,
  ab timestamptz not null default now(),
  n int not null,
  primary key (turnier, wer)
);
alter table public.codeversuche enable row level security;
revoke all on public.codeversuche from anon, authenticated;

-- Betreiber der Website: darf alles
create or replace function public.ist_betreiber() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.leitung l where l.user_id = (select auth.uid()))
$$;
-- Veranstalter: darf mit dem Schlüssel genau ein Turnier bearbeiten
create or replace function public.leitung_stimmt(welches text, geheim text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.zugang z where z.turnier = welches and z.schluessel = geheim)
$$;

-- Speichert den Stand, das Logo oder die Sponsoren eines Turniers mit dem Schlüssel des Veranstalters
create or replace function public.leitung_speichert(welches text, geheim text, was text, bekannt bigint, neu jsonb) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare zeile text; v bigint; alt jsonb;
begin
  if not public.leitung_stimmt(welches, geheim) then return jsonb_build_object('falsch', true); end if;
  if was not in ('stand', 'logo', 'sponsoren') or jsonb_typeof(neu) is distinct from 'object' then raise sqlstate 'PT400' using message = 'Ungültige Daten'; end if;
  zeile := case when was = 'stand' then welches when welches = 'aktuell' then was else was || substr(welches, 2) end;
  select t.stand, t.version into alt, v from public.turnier t where t.id = zeile for update;
  if was = 'stand' and v is distinct from bekannt then return jsonb_build_object('konflikt', true, 'stand', alt, 'version', v); end if;
  update public.turnier t set stand = neu where t.id = zeile returning t.version into v;
  return jsonb_build_object('version', v);
end $$;

-- Code und Schlüssel eines Turniers. Den Schlüssel sieht nur der Betreiber
create or replace function public.zugang_lesen(welches text, geheim text default null) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.ist_betreiber() and not public.leitung_stimmt(welches, geheim) then raise sqlstate 'PT403' using message = 'Kein Zugang'; end if;
  return (select jsonb_build_object('code', z.code, 'schluessel', case when public.ist_betreiber() then z.schluessel end) from public.zugang z where z.turnier = welches);
end $$;
-- Code setzen, mit neu => null ausschalten
create or replace function public.code_setzen(welches text, neu text, geheim text default null) returns void
language plpgsql volatile security definer set search_path = '' as $$
begin
  if not public.ist_betreiber() and not public.leitung_stimmt(welches, geheim) then raise sqlstate 'PT403' using message = 'Kein Zugang'; end if;
  update public.zugang z set code = neu where z.turnier = welches;
  delete from public.codeversuche c where c.turnier = welches; -- ein neuer Code hebt die Sperren dieses Turniers auf
end $$;
-- Neuer Schlüssel: Der bisherige Link des Veranstalters gilt danach nicht mehr
create or replace function public.schluessel_neu(welches text) returns void
language plpgsql volatile security definer set search_path = '' as $$
begin
  if not public.ist_betreiber() then raise sqlstate 'PT403' using message = 'Kein Zugang'; end if;
  update public.zugang z set schluessel = replace(gen_random_uuid()::text, '-', '') where z.turnier = welches;
end $$;

-- Turnier anlegen: false, wenn es den Namen im Link schon gibt
create or replace function public.turnier_neu(kuerzel text, anfang jsonb) returns boolean
language plpgsql volatile security definer set search_path = '' as $$
begin
  if not public.ist_betreiber() then raise sqlstate 'PT403' using message = 'Kein Zugang'; end if;
  if kuerzel !~ '^[a-z0-9]+(-[a-z0-9]+)*$' or length(kuerzel) > 40 or kuerzel in ('aktuell', 'seite') then raise sqlstate 'PT400' using message = 'Ungültiger Name'; end if;
  insert into public.turnier (id, stand) values ('t-' || kuerzel, anfang) on conflict (id) do nothing;
  if not found then return false; end if;
  insert into public.turnier (id) values ('logo-' || kuerzel), ('sponsoren-' || kuerzel);
  insert into public.zugang (turnier) values ('t-' || kuerzel);
  return true;
end $$;
-- Turnier löschen. Das erste Turnier wird nur geleert, weil seine Zeilen fest zur Website gehören
create or replace function public.turnier_weg(welches text) returns void
language plpgsql volatile security definer set search_path = '' as $$
begin
  if not public.ist_betreiber() then raise sqlstate 'PT403' using message = 'Kein Zugang'; end if;
  if welches = 'aktuell' then
    update public.turnier t set stand = '{}' where t.id in ('aktuell', 'logo', 'sponsoren');
    update public.zugang z set code = null, schluessel = replace(gen_random_uuid()::text, '-', '') where z.turnier = 'aktuell';
  elsif welches like 't-%' then
    delete from public.turnier t where t.id in (welches, 'logo' || substr(welches, 2), 'sponsoren' || substr(welches, 2));
  end if;
  delete from public.codeversuche c where c.turnier = welches;
end $$;

-- Ist ein Code eingeschaltet? (verrät ihn nicht)
create or replace function public.code_aktiv(welches text default 'aktuell') returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.zugang z where z.turnier = welches and z.code is not null)
$$;
-- Höchstens 30 falsche Versuche in 15 Minuten, danach stimmt auch der richtige Code nicht mehr
create or replace function public.code_stimmt(eingabe text, welches text default 'aktuell') returns boolean
language plpgsql volatile security definer set search_path = '' as $$
declare kopf json := nullif(current_setting('request.headers', true), '')::json; ich text; anz int;
begin
  if not public.code_aktiv(welches) then return false; end if;
  ich := md5(coalesce(kopf->>'cf-connecting-ip', 'unbekannt'));
  -- Zuerst zählen, dann prüfen: so hilft es auch nicht, viele Versuche gleichzeitig zu schicken
  insert into public.codeversuche as c (turnier, wer, n) values (welches, ich, 1)
    on conflict (turnier, wer) do update set
      n = case when c.ab < now() - interval '15 minutes' then 1 else c.n + 1 end,
      ab = case when c.ab < now() - interval '15 minutes' then now() else c.ab end
    returning c.n into anz;
  if anz > 30 or not exists (select 1 from public.zugang z where z.turnier = welches and z.code = upper(btrim(eingabe))) then return false; end if;
  update public.codeversuche c set n = c.n - 1 where c.turnier = welches and c.wer = ich;
  return true;
end $$;

-- Wer spielt in diesem Spiel? Leer, wenn es das Spiel nicht gibt oder die Gegner noch offen sind.
create or replace function public.spiel_gegner(s jsonb, spiel text) returns text[]
language plpgsql immutable set search_path = '' as $$
declare t text[]; n int; i int; a text; b text; halb jsonb;
begin
  -- Mit extra spielt die letzte Gruppe (Plauschgruppe) auch während der K.-o.-Phase weiter
  t := regexp_match(spiel, '^g(\d{1,2})_(p\d{1,4})_(p\d{1,4})$');
  if t is not null and (s->>'phase' = 'group'
     or s->>'phase' = 'ko' and s->'extra' = 'true'::jsonb and t[1]::int = jsonb_array_length(s->'groups') - 1) then
    if t[2] collate "C" >= t[3] collate "C" then return null; end if;
    if coalesce((s->'groups'->(t[1]::int)) @> jsonb_build_array(t[2], t[3]), false) then return array[t[2], t[3]]; end if;
    return null;
  elsif s->>'phase' = 'ko' then
    if spiel = 'k3' then
      if coalesce((s->'cfg'->>'bronze')::boolean, false) is false then return null; end if;
      a := s->'res'->'k2_0'->>'l'; b := s->'res'->'k2_1'->>'l';
    else
      t := regexp_match(spiel, '^k(\d{1,2})_(\d{1,2})$');
      if t is null then return null; end if;
      n := t[1]::int; i := t[2]::int;
      if n < 1 or i >= n or n * 2 > jsonb_array_length(s->'ko') then return null; end if;
      if n * 2 = jsonb_array_length(s->'ko') then
        a := s->'ko'->>(2 * i); b := s->'ko'->>(2 * i + 1);
      else
        a := s->'res'->('k' || 2 * n || '_' || 2 * i)->>'w'; b := s->'res'->('k' || 2 * n || '_' || 2 * i + 1)->>'w';
      end if;
    end if;
    if a is null or b is null then return null; end if;
    return array[a, b];
  end if;
  return null;
end $$;

-- Speichert, was Spieler mit dem Code ändern dürfen, und nur das:
--   ein neues Resultat für ein Spiel, das gerade an einem Board steht,
--   das nächste Spiel an einem frei gewordenen Board,
--   den ersten 180er.
-- Alles andere im übergebenen Stand wird abgelehnt oder nicht beachtet.
create or replace function public.spieler_speichert(eingabe text, bekannt bigint, neu jsonb, welches text default 'aktuell') returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  alt jsonb; v bigint; aus jsonb; k text; r jsonb; g text[]; best int; mitrest boolean; jetzt bigint := floor(extract(epoch from clock_timestamp()) * 1000);
  i int; x text; y text; live jsonb := '[]'; seit jsonb := '{}'; besetzt text[] := '{}'; e jsonb;
begin
  if not public.code_stimmt(eingabe, welches) then return jsonb_build_object('falsch', true); end if; -- kein Fehler, sonst ginge der gezählte Versuch verloren
  select t.stand, t.version into alt, v from public.turnier t where t.id = welches for update;
  if v is distinct from bekannt then return jsonb_build_object('konflikt', true, 'stand', alt, 'version', v); end if;
  if alt->>'phase' not in ('group', 'ko') or alt->>'phase' is null or neu->>'phase' is distinct from alt->>'phase'
     or neu->>'tid' is distinct from alt->>'tid'
     or jsonb_typeof(neu->'res') is distinct from 'object' or jsonb_typeof(neu->'live') is distinct from 'array'
     or pg_column_size(neu) > 500000 then
    raise sqlstate 'PT400' using message = 'Ungültiger Stand';
  end if;
  aus := alt;

  -- Bestehende Resultate müssen unverändert sein
  if not (neu->'res') @> (alt->'res') then raise sqlstate 'PT400' using message = 'Bestehende Resultate kann nur die Leitung ändern'; end if;
  for k, r in select * from jsonb_each(neu->'res') loop
    if alt->'res' ? k then
      if alt->'res'->k <> r then raise sqlstate 'PT400' using message = 'Bestehende Resultate kann nur die Leitung ändern'; end if;
      continue;
    end if;
    g := public.spiel_gegner(alt, k);
    if g is null or not (alt->'live') ? k then raise sqlstate 'PT400' using message = 'Dieses Spiel läuft an keinem Board'; end if;
    best := (alt->'cfg'->>(case when k like 'g%' then 'grpBest' else 'koBest' end))::int;
    mitrest := k like 'g%' and best = 1 and (alt->'cfg'->>'rest')::boolean;
    if not coalesce(r->>'w' = any (g) and r->>'l' = any (g) and r->>'w' <> r->>'l'
       and r->>'wl' ~ '^\d{1,2}$' and r->>'ll' ~ '^\d{1,2}$' and r->>'rest' ~ '^\d{1,3}$', false) then
      raise sqlstate 'PT400' using message = 'Ungültiges Resultat';
    end if;
    if (r->>'wl')::int <> (best + 1) / 2 or (r->>'ll')::int >= (best + 1) / 2
       or (mitrest and (r->>'rest')::int not between 1 and 501) or (not mitrest and (r->>'rest')::int <> 0) then
      raise sqlstate 'PT400' using message = 'Ungültiges Resultat';
    end if;
    aus := jsonb_set(aus, array['res', k], jsonb_build_object('w', r->>'w', 'l', r->>'l', 'wl', (r->>'wl')::int, 'll', (r->>'ll')::int, 'rest', (r->>'rest')::int, 't', jetzt));
    aus := aus #- array['hold', k];
  end loop;

  -- Boards: laufende Spiele bleiben, freie Boards bekommen ein gültiges offenes Spiel
  if jsonb_array_length(neu->'live') <> jsonb_array_length(alt->'live') then raise sqlstate 'PT400' using message = 'Ungültige Boards'; end if;
  for i in 0 .. jsonb_array_length(alt->'live') - 1 loop
    x := alt->'live'->>i; y := neu->'live'->>i;
    if x is not null and not (aus->'res') ? x and y is distinct from x then raise sqlstate 'PT400' using message = 'Laufende Spiele kann nur die Leitung verschieben'; end if;
    if y is not null and y is distinct from x or y is not null and (aus->'res') ? y then
      g := public.spiel_gegner(aus, y);
      if g is null or (aus->'res') ? y then raise sqlstate 'PT400' using message = 'Ungültiges Spiel am Board'; end if;
    end if;
    if y is not null then
      g := public.spiel_gegner(aus, y);
      if g is not null then
        if besetzt && g then raise sqlstate 'PT400' using message = 'Niemand spielt an zwei Boards'; end if;
        besetzt := besetzt || g;
      end if;
      seit := seit || jsonb_build_object(y, coalesce(alt->'seit'->y, to_jsonb(jetzt)));
    end if;
    live := live || jsonb_build_array(y);
  end loop;
  aus := aus || jsonb_build_object('live', live, 'seit', seit);

  -- Erster 180er: eintragen, solange keiner steht; zurücknehmen nur, solange dieses Spiel noch läuft
  e := nullif(neu->'e180', 'null');
  if nullif(alt->'e180', 'null') is null then
    if e is not null then
      g := public.spiel_gegner(alt, e->>'m');
      if g is null or not (alt->'live') ? (e->>'m') or not coalesce(e->>'p' = any (g), false) then raise sqlstate 'PT400' using message = 'Ungültiger 180er'; end if;
      aus := aus || jsonb_build_object('e180', jsonb_build_object('p', e->>'p', 'm', e->>'m', 't', jetzt));
    end if;
  elsif e is null and coalesce((alt->'live') ? (alt->'e180'->>'m'), false) then
    aus := aus || jsonb_build_object('e180', null);
  end if;

  aus := aus || jsonb_build_object('rev', coalesce((alt->>'rev')::bigint, 0) + 1, 'w', left(coalesce(neu->>'w', ''), 12));
  update public.turnier t set stand = aus where t.id = welches returning t.version into v;
  return jsonb_build_object('stand', aus, 'version', v);
end $$;

-- Fassung dieser Datei, damit die Website merkt, ob sie nochmals ausgeführt werden muss. 2: Plauschgruppe
create or replace function public.fassung() returns int
language sql immutable set search_path = '' as $$ select 2 $$;
revoke all on function public.fassung() from public, anon, authenticated;
grant execute on function public.fassung() to anon, authenticated;

revoke all on function public.ist_betreiber(), public.leitung_stimmt(text, text), public.leitung_speichert(text, text, text, bigint, jsonb), public.zugang_lesen(text, text),
  public.code_setzen(text, text, text), public.schluessel_neu(text), public.turnier_neu(text, jsonb), public.turnier_weg(text), public.code_aktiv(text), public.code_stimmt(text, text),
  public.spiel_gegner(jsonb, text), public.spieler_speichert(text, bigint, jsonb, text) from public, anon, authenticated;
grant execute on function public.leitung_stimmt(text, text), public.leitung_speichert(text, text, text, bigint, jsonb), public.zugang_lesen(text, text), public.code_setzen(text, text, text),
  public.code_aktiv(text), public.code_stimmt(text, text), public.spieler_speichert(text, bigint, jsonb, text) to anon, authenticated;
grant execute on function public.schluessel_neu(text), public.turnier_neu(text, jsonb), public.turnier_weg(text) to authenticated;
notify pgrst, 'reload schema';
