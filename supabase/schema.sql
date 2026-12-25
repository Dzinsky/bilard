-- Bilard: baza w Supabase.
-- 1. Wklej całość w Supabase → SQL Editor i uruchom (Run). Można uruchomić ponownie, danych nie skasuje.
-- 2. Potem osobno ustaw kod klubu (instrukcja na dole). Kodu nie zapisuj w tym pliku, bo repozytorium jest publiczne.

create schema if not exists extensions;
create extension if not exists pgcrypto with schema extensions;

-- Rzeczy niewidoczne z internetu: kod klubu i licznik błędnych prób.
create schema if not exists klub;
revoke all on schema klub from public;

create table if not exists klub.kod (
  jeden boolean primary key default true check (jeden),
  hash  text not null
);
create table if not exists klub.proby (
  minuta timestamptz primary key,
  ile    int not null
);
alter table klub.kod enable row level security;
alter table klub.proby enable row level security;
create sequence if not exists klub.rev;

-- Wszystkie dane aplikacji: tbl = rodzaj, id = identyfikator, rev = numer kolejnej zmiany.
create table if not exists public.records (
  tbl        text        not null check (tbl in ('players', 'seasons', 'tournaments', 'matches', 'meta')),
  id         text        not null check (length(id) between 1 and 80),
  data       jsonb       not null,
  deleted    boolean     not null default false,
  rev        bigint      not null,
  updated_at timestamptz not null default now(),
  primary key (tbl, id)
);
create unique index if not exists records_rev on public.records (rev);

-- Oglądać może każdy. Bezpośrednio pisać nie może nikt: tylko funkcja zapisz(), która sprawdza kod.
alter table public.records enable row level security;
drop policy if exists "oglada kazdy" on public.records;
create policy "oglada kazdy" on public.records for select to anon, authenticated using (true);
revoke all on public.records from public, anon, authenticated;
grant usage on schema public to anon, authenticated;
grant select on public.records to anon, authenticated;

-- Zapis zmian. rows: [{tbl, id, data, deleted, base}], base = rev, na którym opiera się zmiana.
-- Gdy ktoś zmienił rekord w międzyczasie, nie nadpisuje go, tylko oddaje w "conflicts".
create or replace function public.zapisz(code text, rows jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  r jsonb;
  cur public.records;
  n bigint;
  saved jsonb := '[]';
  conflicts jsonb := '[]';
  teraz timestamptz := date_trunc('minute', now());
  dobry text;
begin
  -- Najwyżej 20 błędnych kodów na minutę, żeby nie dało się go zgadywać.
  if coalesce((select p.ile from klub.proby p where p.minuta = teraz), 0) >= 20 then
    return jsonb_build_object('status', 'za-duzo-prob');
  end if;
  select k.hash into dobry from klub.kod k;
  if dobry is null then return jsonb_build_object('status', 'brak-kodu'); end if;
  if code is null or length(code) > 72 or extensions.crypt(code, dobry) <> dobry then
    insert into klub.proby as p values (teraz, 1) on conflict (minuta) do update set ile = p.ile + 1;
    delete from klub.proby p where p.minuta < teraz - interval '1 day';
    return jsonb_build_object('status', 'zly-kod');
  end if;

  if jsonb_typeof(rows) <> 'array' or jsonb_array_length(rows) > 500 then
    raise exception 'zla paczka danych';
  end if;
  -- Zapisy po kolei: kto ma większy rev, ten na pewno jest widoczny później.
  perform pg_advisory_xact_lock(8910);
  for r in select value from jsonb_array_elements(rows) loop
    select * into cur from public.records x where x.tbl = r->>'tbl' and x.id = r->>'id';
    if coalesce(cur.rev, 0) <> coalesce((r->>'base')::bigint, 0) then
      conflicts := conflicts || jsonb_build_array(jsonb_build_object(
        'tbl', r->>'tbl', 'id', r->>'id', 'data', cur.data, 'deleted', coalesce(cur.deleted, true), 'rev', coalesce(cur.rev, 0)));
      continue;
    end if;
    if length(r::text) > 100000 then raise exception 'za duzy rekord'; end if;
    n := nextval('klub.rev');
    if coalesce((r->>'deleted')::boolean, false) then
      -- Usunięcie tylko oznacza rekord; dane zostają i można je odzyskać.
      update public.records x set deleted = true, rev = n, updated_at = now() where x.tbl = r->>'tbl' and x.id = r->>'id';
    else
      insert into public.records as x (tbl, id, data, deleted, rev, updated_at)
      values (r->>'tbl', r->>'id', r->'data', false, n, now())
      on conflict (tbl, id) do update set data = excluded.data, deleted = false, rev = n, updated_at = now();
    end if;
    saved := saved || jsonb_build_array(jsonb_build_object('tbl', r->>'tbl', 'id', r->>'id', 'rev', n));
  end loop;
  return jsonb_build_object('status', 'ok', 'saved', saved, 'conflicts', conflicts);
end $$;
revoke all on function public.zapisz(text, jsonb) from public;
grant execute on function public.zapisz(text, jsonb) to anon, authenticated;

-- To samo co zapisz(), ale kod klubu przychodzi w nagłówku x-klub-key (dla narzędzi, które same nie znają kodu).
create or replace function public.zapisz_naglowek(rows jsonb) returns jsonb
language sql set search_path = '' as $$
  select public.zapisz(current_setting('request.headers', true)::json->>'x-klub-key', rows)
$$;
revoke all on function public.zapisz_naglowek(jsonb) from public;
grant execute on function public.zapisz_naglowek(jsonb) to anon;

-- Ustawia albo zmienia kod klubu. Działa tylko w SQL Editor.
create or replace function klub.ustaw_kod(kod text) returns text
language plpgsql set search_path = '' as $$
begin
  if length(trim(kod)) < 8 or length(trim(kod)) > 40 then raise exception 'Kod musi mieć od 8 do 40 znaków'; end if;
  insert into klub.kod (jeden, hash) values (true, extensions.crypt(trim(kod), extensions.gen_salt('bf', 8)))
  on conflict (jeden) do update set hash = excluded.hash;
  return 'Kod ustawiony';
end $$;
revoke all on function klub.ustaw_kod(text) from public;

-- Kod klubu: w nowym oknie SQL Editor uruchom jedną linię z własnym kodem:
--   select klub.ustaw_kod('tu-wasz-kod');
-- Zmiana kodu: ta sama linia z nowym kodem. Stary od razu przestaje działać.
