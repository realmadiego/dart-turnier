-- Benachrichtigungen aufs Handy, wenn ein Spieler dran ist.
-- Einmal im SQL-Editor von Supabase ausführen, nach supabase.sql und supabase-turniere.sql.
-- Mehrfaches Ausführen schadet nicht. Turnierdaten und Rechte bleiben unverändert.

create extension if not exists pg_net with schema extensions; -- verschickt Webanfragen im Hintergrund

-- Alles Interne liegt in einem eigenen Schema, das von aussen nicht erreichbar ist
create schema if not exists push;
revoke all on schema push from public, anon, authenticated;

-- Schlüsselpaar der Website: entsteht hier und verlässt die Datenbank nie (nur der öffentliche Teil)
create table if not exists push.schluessel (
  id int primary key default 1 check (id = 1),
  geheim numeric not null,
  oeffentlich text not null
);
-- Ausweis pro Dienst (Apple, Google, ...), 12 Stunden gültig
create table if not exists push.ausweise (dienst text primary key, wert text not null, bis timestamptz not null);
-- Geräte, die benachrichtigt werden wollen
create table if not exists push.geraete (
  adresse text primary key,
  spieler text not null,
  turnier text not null,
  seit timestamptz not null default now(),
  probe timestamptz,
  anfrage bigint
);
alter table push.schluessel enable row level security;
alter table push.ausweise enable row level security;
alter table push.geraete enable row level security;

-- Signatur nach ES256 (Kurve P-256), weil Postgres sie nicht mitbringt
create or replace function push.zahl(b bytea) returns numeric language plpgsql immutable set search_path = '' as $$
declare z numeric := 0; i int;
begin
  for i in 0 .. length(b) - 1 loop z := z * 256 + get_byte(b, i); end loop;
  return z;
end $$;
create or replace function push.bytes32(z numeric) returns bytea language plpgsql immutable set search_path = '' as $$
declare b bytea := decode(repeat('00', 32), 'hex'); i int;
begin
  for i in reverse 31 .. 0 loop b := set_byte(b, i, mod(z, 256)::int); z := div(z, 256); end loop;
  return b;
end $$;
create or replace function push.b64(b bytea) returns text language sql immutable set search_path = '' as $$
  select translate(encode(b, 'base64'), E'+/=\n', '-_')
$$;
create or replace function push.kehrwert(a numeric, m numeric) returns numeric language plpgsql immutable set search_path = '' as $$
declare r0 numeric := m; r1 numeric := mod(mod(a, m) + m, m); t0 numeric := 0; t1 numeric := 1; q numeric; x numeric;
begin
  while r1 <> 0 loop
    q := div(r0, r1);
    x := r0 - q * r1; r0 := r1; r1 := x;
    x := t0 - q * t1; t0 := t1; t1 := x;
  end loop;
  return mod(t0 + m, m);
end $$;
-- k-Faches des Basispunkts als [x, y]
create or replace function push.punkt(k numeric) returns numeric[] language plpgsql immutable set search_path = '' as $$
declare
  p constant numeric := 115792089210356248762697446949407573530086143415290314195533631308867097853951;
  gx constant numeric := 48439561293906451759052585252797914202762949526041747995844080717082404635286;
  gy constant numeric := 36134250956749795798585127919587881956611106672985015071877198253568414405109;
  x numeric := 0; y numeric := 1; z numeric := 0; bits int[] := '{}'; i int;
  a numeric; b numeric; c numeric; d numeric; h numeric; r numeric; x2 numeric; zi numeric;
begin
  while k > 0 loop bits := bits || mod(k, 2)::int; k := div(k, 2); end loop;
  for i in reverse coalesce(array_length(bits, 1), 0) .. 1 loop
    if z <> 0 then -- verdoppeln
      d := mod(z * z, p); a := mod(y * y, p); b := mod(x * a, p);
      c := mod(3 * (x - d) * (x + d), p);
      x2 := mod(c * c - 8 * b, p);
      z := mod(2 * y * z, p);
      y := mod(c * (4 * b - x2) - 8 * a * a, p); x := x2;
    end if;
    if bits[i] = 1 then
      if z = 0 then x := gx; y := gy; z := 1;
      else -- Basispunkt dazuzählen
        a := mod(z * z, p); h := mod(gx * a - x, p); r := mod(gy * mod(a * z, p) - y, p);
        if h = 0 then raise exception 'Sonderfall'; end if;
        b := mod(h * h, p); c := mod(h * b, p); d := mod(x * b, p);
        x2 := mod(r * r - c - 2 * d, p);
        y := mod(r * (d - x2) - y * c, p); x := x2; z := mod(z * h, p);
      end if;
    end if;
  end loop;
  zi := push.kehrwert(z, p); a := mod(zi * zi, p);
  return array[mod(mod(x * a, p) + p, p), mod(mod(y * mod(a * zi, p), p) + p, p)];
end $$;
create or replace function push.zufall() returns numeric language sql volatile set search_path = '' as $$
  select mod(push.zahl(sha256(convert_to(gen_random_uuid()::text || gen_random_uuid()::text || gen_random_uuid()::text || gen_random_uuid()::text, 'UTF8'))),
    115792089210356248762697446949407573529996955224135760342422259061068512044368) + 1
$$;
create or replace function push.signiere(t text) returns text language plpgsql volatile set search_path = '' as $$
declare
  n constant numeric := 115792089210356248762697446949407573529996955224135760342422259061068512044369;
  k numeric; r numeric; s numeric; g numeric;
begin
  select geheim into strict g from push.schluessel;
  loop
    k := push.zufall(); r := mod((push.punkt(k))[1], n);
    s := mod(push.kehrwert(k, n) * mod(push.zahl(sha256(convert_to(t, 'UTF8'))) + r * g, n), n);
    exit when r <> 0 and s <> 0;
  end loop;
  return t || '.' || push.b64(push.bytes32(r) || push.bytes32(s));
end $$;

do $$
declare g numeric := push.zufall(); q numeric[];
begin
  if not exists (select 1 from push.schluessel) then
    q := push.punkt(g);
    insert into push.schluessel (geheim, oeffentlich) values (g, push.b64('\x04'::bytea || push.bytes32(q[1]) || push.bytes32(q[2])));
  end if;
end $$;

-- Schickt einem Gerät ein leeres Zeichen. Den Text holt sich das Gerät selbst, Apple und Google sehen ihn nicht.
create or replace function push.sende(ziel text) returns void language plpgsql volatile set search_path = '' as $$
declare d text := substring(ziel from '^https://[^/]+'); a text;
begin
  select w.wert into a from push.ausweise w where w.dienst = d and w.bis > now();
  if a is null then
    a := push.signiere(push.b64(convert_to('{"typ":"JWT","alg":"ES256"}', 'UTF8')) || '.' ||
      push.b64(convert_to(json_build_object('aud', d, 'exp', floor(extract(epoch from now()))::bigint + 13 * 3600, 'sub', 'https://dartduell.ch')::text, 'UTF8')));
    insert into push.ausweise values (d, a, now() + interval '12 hours') on conflict (dienst) do update set wert = excluded.wert, bis = excluded.bis;
  end if;
  update push.geraete g set anfrage = net.http_post(url := ziel, body := null, timeout_milliseconds := 10000,
    headers := jsonb_build_object('TTL', '900', 'Urgency', 'high', 'Authorization', 'vapid t=' || a || ', k=' || (select s.oeffentlich from push.schluessel s)))
    where g.adresse = ziel;
end $$;

-- Sobald ein Spiel an ein Board kommt, erhalten beide Spieler ein Zeichen.
-- Ein Fehler hier darf das Speichern von Resultaten nie verhindern.
create or replace function push.melde() returns trigger language plpgsql security definer set search_path = '' as $$
declare a text;
begin
  begin
    delete from push.geraete g using net._http_response r where r.id = g.anfrage and r.status_code in (404, 410); -- abgemeldete Geräte
    for a in
      select distinct g.adresse from jsonb_array_elements_text(new.stand->'live') spiel
      join push.geraete g on g.turnier = new.stand->>'tid' and g.spieler = any (public.spiel_gegner(new.stand, spiel))
      where spiel is not null and not coalesce((old.stand->'live') ? spiel and old.stand->>'tid' = new.stand->>'tid', false)
    loop perform push.sende(a); end loop;
  exception when others then raise warning 'Benachrichtigung: %', sqlerrm;
  end;
  return null;
end $$;
drop trigger if exists push_melde on public.turnier;
create trigger push_melde after update on public.turnier for each row
  when (new.stand->'live' is distinct from old.stand->'live') execute function push.melde();

-- Diese vier Aufrufe nutzt die Website
create or replace function public.push_schluessel() returns text language sql stable security definer set search_path = '' as $$
  select oeffentlich from push.schluessel
$$;
drop function if exists public.push_an(text, text);
create or replace function public.push_an(ziel text, wer text, welches text default 'aktuell') returns boolean
language plpgsql volatile security definer set search_path = '' as $$
declare s jsonb;
begin
  -- Nur echte Benachrichtigungsdienste, sonst liesse sich die Datenbank auf fremde Adressen ansetzen
  if length(ziel) > 1000 or ziel !~ '^https://(fcm\.googleapis\.com|jmt17\.google\.com|updates\.push\.services\.mozilla\.com|[a-z0-9-]+\.push\.apple\.com|[a-z0-9.-]+\.notify\.windows\.com)/[A-Za-z0-9_:/.?=&%~+-]+$' then return false; end if;
  select t.stand into s from public.turnier t where t.id = welches;
  if not coalesce(s->'players' @> jsonb_build_array(jsonb_build_object('id', wer)), false) then return false; end if;
  delete from push.geraete g where g.seit < now() - interval '60 days' or (g.seit < now() - interval '2 days' and not exists (select 1 from public.turnier t where t.stand->>'tid' = g.turnier));
  if (select count(*) from push.geraete) >= 1000 then return false; end if;
  insert into push.geraete (adresse, spieler, turnier) values (ziel, wer, s->>'tid')
    on conflict (adresse) do update set spieler = excluded.spieler, turnier = excluded.turnier, seit = now();
  return true;
end $$;
create or replace function public.push_aus(ziel text) returns void language sql volatile security definer set search_path = '' as $$
  delete from push.geraete g where g.adresse = ziel
$$;
create or replace function public.push_probe(ziel text) returns boolean
language plpgsql volatile security definer set search_path = '' as $$
begin
  update push.geraete g set probe = now() where g.adresse = ziel and coalesce(g.probe < now() - interval '10 seconds', true);
  if not found then return false; end if;
  perform push.sende(ziel);
  return true;
end $$;

revoke all on all tables in schema push from public, anon, authenticated;
revoke all on all functions in schema push from public, anon, authenticated;
revoke all on function public.push_schluessel(), public.push_an(text, text, text), public.push_aus(text), public.push_probe(text) from public;
grant execute on function public.push_schluessel(), public.push_an(text, text, text), public.push_aus(text), public.push_probe(text) to anon, authenticated;
notify pgrst, 'reload schema';
