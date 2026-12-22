-- Turnier-Code für Spieler. Einmal im SQL-Editor von Supabase ausführen, nach supabase.sql.
-- Mehrfaches Ausführen schadet nicht. Bestehende Turnierdaten und Rechte bleiben unverändert.

-- Der Code selbst: lesen, erstellen und löschen kann ihn nur die Leitung
create table if not exists public.turniercode (
  id int primary key default 1 check (id = 1),
  code text not null
);
-- Drei Buchstaben und eine Zahl. Codes in der früheren, längeren Form fallen weg.
alter table public.turniercode drop constraint if exists turniercode_code_check;
delete from public.turniercode where code !~ '^[A-Z]{3}[0-9]$';
alter table public.turniercode add constraint turniercode_code_check check (code ~ '^[A-Z]{3}[0-9]$');
alter table public.turniercode enable row level security;
revoke all on public.turniercode from anon, authenticated;
grant select, insert, update, delete on public.turniercode to authenticated;
drop policy if exists "Nur Leitung" on public.turniercode;
create policy "Nur Leitung" on public.turniercode for all to authenticated
  using (exists (select 1 from public.leitung l where l.user_id = (select auth.uid())))
  with check (exists (select 1 from public.leitung l where l.user_id = (select auth.uid())));

-- Ist ein Code eingeschaltet? (verrät ihn nicht)
create or replace function public.code_aktiv() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.turniercode)
$$;

-- Falsche Versuche pro Internetanschluss (nur als Prüfsumme gespeichert), damit niemand den kurzen Code durchprobiert
create table if not exists public.codeversuche (
  wer text primary key,
  ab timestamptz not null default now(),
  n int not null
);
alter table public.codeversuche enable row level security;
revoke all on public.codeversuche from anon, authenticated;

-- Ein neuer oder ausgeschalteter Code hebt alle Sperren auf
create or replace function public.versuche_leeren() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  delete from public.codeversuche where true;
  return null;
end $$;
drop trigger if exists versuche_leeren on public.turniercode;
create trigger versuche_leeren after insert or update or delete on public.turniercode
  for each statement execute function public.versuche_leeren();

-- Höchstens 30 falsche Versuche in 15 Minuten, danach stimmt auch der richtige Code nicht mehr
drop function if exists public.code_stimmt(text);
create function public.code_stimmt(eingabe text) returns boolean
language plpgsql volatile security definer set search_path = '' as $$
declare kopf json := nullif(current_setting('request.headers', true), '')::json; ich text; z int;
begin
  ich := md5(coalesce(kopf->>'cf-connecting-ip', 'unbekannt'));
  -- Zuerst zählen, dann prüfen: so hilft es auch nicht, viele Versuche gleichzeitig zu schicken
  insert into public.codeversuche as c (wer, n) values (ich, 1)
    on conflict (wer) do update set
      n = case when c.ab < now() - interval '15 minutes' then 1 else c.n + 1 end,
      ab = case when c.ab < now() - interval '15 minutes' then now() else c.ab end
    returning c.n into z;
  if z > 30 or not exists (select 1 from public.turniercode t where t.code = upper(btrim(eingabe))) then return false; end if;
  update public.codeversuche c set n = c.n - 1 where c.wer = ich;
  return true;
end $$;

-- Wer spielt in diesem Spiel? Leer, wenn es das Spiel nicht gibt oder die Gegner noch offen sind.
create or replace function public.spiel_gegner(s jsonb, spiel text) returns text[]
language plpgsql immutable set search_path = '' as $$
declare t text[]; n int; i int; a text; b text; halb jsonb;
begin
  if s->>'phase' = 'group' then
    t := regexp_match(spiel, '^g(\d{1,2})_(p\d{1,4})_(p\d{1,4})$');
    if t is null or t[2] collate "C" >= t[3] collate "C" then return null; end if;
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
create or replace function public.spieler_speichert(eingabe text, bekannt bigint, neu jsonb) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  alt jsonb; v bigint; aus jsonb; k text; r jsonb; g text[]; best int; mitrest boolean; jetzt bigint := floor(extract(epoch from clock_timestamp()) * 1000);
  i int; x text; y text; live jsonb := '[]'; seit jsonb := '{}'; besetzt text[] := '{}'; e jsonb;
begin
  if not public.code_stimmt(eingabe) then return jsonb_build_object('falsch', true); end if; -- kein Fehler, sonst ginge der gezählte Versuch verloren
  select t.stand, t.version into alt, v from public.turnier t where t.id = 'aktuell' for update;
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
    best := (alt->'cfg'->>(case when alt->>'phase' = 'group' then 'grpBest' else 'koBest' end))::int;
    mitrest := alt->>'phase' = 'group' and best = 1 and (alt->'cfg'->>'rest')::boolean;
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
  update public.turnier t set stand = aus where t.id = 'aktuell' returning t.version into v;
  return jsonb_build_object('stand', aus, 'version', v);
end $$;

revoke all on function public.versuche_leeren(), public.code_aktiv(), public.code_stimmt(text), public.spiel_gegner(jsonb, text), public.spieler_speichert(text, bigint, jsonb) from public, anon, authenticated;
grant execute on function public.code_aktiv(), public.code_stimmt(text), public.spieler_speichert(text, bigint, jsonb) to anon, authenticated;
notify pgrst, 'reload schema';
