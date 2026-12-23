-- Receptenboek: databasestructuur voor Supabase.
-- Plak dit hele bestand in Supabase > SQL Editor en klik op Run.
-- Het script mag vaker worden uitgevoerd; bestaande gegevens blijven staan.

create extension if not exists pgcrypto with schema extensions;

-- ===================== TABELLEN =====================
create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  username text not null check (username ~ '^[A-Za-z0-9._-]{3,30}$'),
  created_at timestamptz not null default now()
);
create unique index if not exists profiles_username_key on public.profiles (lower(username));

create table if not exists public.books (
  id uuid primary key,
  owner uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  name text not null check (length(name) between 1 and 80),
  description text not null default '' check (length(description) <= 500),
  info text not null default '' check (length(info) <= 20000),
  color text not null default 'petrol' check (length(color) <= 20),
  use_base boolean not null default false,
  portions jsonb not null,
  categories jsonb not null default '[]',
  archived_at timestamptz,
  created_at timestamptz not null default now()
);
-- Standaardbereiding van het boek: {mode: oven | custom | none, label}
alter table public.books add column if not exists prep jsonb;
create index if not exists books_owner_idx on public.books (owner);

create table if not exists public.recipes (
  id uuid primary key,
  owner uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  book_id uuid not null references public.books (id) on delete cascade,
  name text not null check (length(name) between 1 and 120),
  is_base boolean not null default false,
  categories jsonb not null default '[]',
  best_version_id uuid,
  archived_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists recipes_owner_idx on public.recipes (owner);
create index if not exists recipes_book_idx on public.recipes (book_id);

create table if not exists public.recipe_versions (
  id uuid primary key,
  owner uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  recipe_id uuid not null references public.recipes (id) on delete cascade,
  date date,
  -- Een basis die nog gebruikt wordt kan niet verdwijnen (controle aan het eind van de transactie,
  -- zodat een heel boek verwijderen wel kan).
  base_recipe_id uuid references public.recipes (id) on delete no action deferrable initially deferred,
  base_grams numeric check (base_grams > 0),
  ingredients jsonb not null default '[]' check (jsonb_typeof(ingredients) = 'array' and jsonb_array_length(ingredients) <= 200),
  steps jsonb not null default '[]' check (jsonb_typeof(steps) = 'array' and jsonb_array_length(steps) <= 200),
  notes text not null default '' check (length(notes) <= 20000),
  oven jsonb,
  portions jsonb,
  rating numeric not null default 0 check (rating between 0 and 5),
  created_at timestamptz not null default now()
);
create index if not exists versions_owner_idx on public.recipe_versions (owner);
create index if not exists versions_recipe_idx on public.recipe_versions (recipe_id);
create index if not exists versions_base_idx on public.recipe_versions (base_recipe_id);

create table if not exists public.units (
  id uuid primary key,
  owner uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  ingredient text not null check (length(ingredient) between 1 and 120),
  unit text not null check (length(unit) between 1 and 20),
  grams numeric not null check (grams > 0)
);
create index if not exists units_owner_idx on public.units (owner);

create table if not exists public.list_items (
  id uuid primary key,
  owner uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  book_id uuid,
  recipe_id uuid,
  name text not null check (length(name) <= 120),
  number int not null default 1,
  rows jsonb not null,
  base_name text,
  factor numeric not null check (factor > 0),
  portion_grams numeric,
  oven text,
  steps jsonb not null default '[]',
  notes text not null default '',
  created_at timestamptz not null default now()
);
create index if not exists list_owner_idx on public.list_items (owner);

create table if not exists public.friendships (
  id uuid primary key default gen_random_uuid(),
  requester uuid not null references public.profiles (id) on delete cascade,
  addressee uuid not null references public.profiles (id) on delete cascade,
  status text not null default 'pending' check (status in ('pending', 'accepted')),
  created_at timestamptz not null default now(),
  check (requester <> addressee)
);
create unique index if not exists friendships_pair_key
  on public.friendships (least(requester, addressee), greatest(requester, addressee));
create index if not exists friendships_addressee_idx on public.friendships (addressee);

create table if not exists public.shares (
  id uuid primary key default gen_random_uuid(),
  owner uuid not null references public.profiles (id) on delete cascade,
  recipient uuid not null references public.profiles (id) on delete cascade,
  book_id uuid references public.books (id) on delete cascade,
  recipe_id uuid references public.recipes (id) on delete cascade,
  title text not null,
  status text not null default 'pending' check (status in ('pending', 'accepted')),
  created_at timestamptz not null default now(),
  check (owner <> recipient),
  check ((book_id is null) <> (recipe_id is null))
);
create unique index if not exists shares_unique
  on public.shares (recipient, coalesce(book_id, recipe_id));
create index if not exists shares_owner_idx on public.shares (owner);
create index if not exists shares_book_idx on public.shares (book_id);
create index if not exists shares_recipe_idx on public.shares (recipe_id);

-- Een eigen recept voorstellen aan de eigenaar van een gedeeld boek. 'data' is een momentopname.
create table if not exists public.suggestions (
  id uuid primary key default gen_random_uuid(),
  book_id uuid not null references public.books (id) on delete cascade,
  owner uuid not null references public.profiles (id) on delete cascade,
  sender uuid not null references public.profiles (id) on delete cascade,
  title text not null check (length(title) between 1 and 120),
  note text not null default '' check (length(note) <= 300),
  data jsonb not null check (jsonb_typeof(data) = 'object'),
  status text not null default 'pending' check (status in ('pending', 'accepted', 'declined')),
  created_at timestamptz not null default now()
);
create index if not exists suggestions_owner_idx on public.suggestions (owner);
create index if not exists suggestions_sender_idx on public.suggestions (sender);
create index if not exists suggestions_book_idx on public.suggestions (book_id);

-- Alleen toegankelijk via functies hieronder (RLS aan, geen policies).
create table if not exists public.app_heartbeat (
  id int primary key default 1 check (id = 1),
  last_ping timestamptz not null default now()
);
insert into public.app_heartbeat (id) values (1) on conflict do nothing;
create table if not exists public.login_attempts (
  username text not null,
  at timestamptz not null default now()
);
create index if not exists login_attempts_idx on public.login_attempts (username, at);

-- ===================== HULPFUNCTIES VOOR RLS =====================
-- 'security definer' voorkomt dat policies elkaar in een kringetje aanroepen.

create or replace function public.can_read_book(b uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.shares s join public.books k on k.id = s.book_id
    where s.book_id = b and s.recipient = (select auth.uid()) and s.status = 'accepted' and k.archived_at is null);
$$;

-- Rechtstreeks gedeeld: het recept zelf of het hele boek, en niet gearchiveerd.
create or replace function public.recipe_shared(r uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.recipes x
    join public.shares s on (s.recipe_id = x.id or s.book_id = x.book_id)
    join public.books k on k.id = x.book_id
    where x.id = r and s.recipient = (select auth.uid()) and s.status = 'accepted'
      and k.archived_at is null and (x.archived_at is null or x.is_base));
$$;

-- Ook leesbaar: een basisrecept dat door een gedeeld recept van dezelfde eigenaar gebruikt wordt.
create or replace function public.can_read_recipe(r uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select public.recipe_shared(r) or exists (
    select 1 from public.recipe_versions v
    join public.recipes b on b.id = v.base_recipe_id
    join public.recipes x on x.id = v.recipe_id
    where v.base_recipe_id = r and x.owner = b.owner and public.recipe_shared(x.id));
$$;

create or replace function public.owns_book(b uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.books where id = b and owner = (select auth.uid()));
$$;
create or replace function public.owns_recipe(r uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.recipes where id = r and owner = (select auth.uid()));
$$;
create or replace function public.shares_with_me(u uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.shares where owner = u and recipient = (select auth.uid()) and status = 'accepted');
$$;
create or replace function public.knows(u uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.friendships f where (f.requester, f.addressee) in ((u, (select auth.uid())), ((select auth.uid()), u)))
      or exists (select 1 from public.shares s where (s.owner, s.recipient) in ((u, (select auth.uid())), ((select auth.uid()), u)))
      or exists (select 1 from public.suggestions g where (g.owner, g.sender) in ((u, (select auth.uid())), ((select auth.uid()), u)));
$$;

-- ===================== ROW LEVEL SECURITY =====================
alter table public.profiles enable row level security;
alter table public.books enable row level security;
alter table public.recipes enable row level security;
alter table public.recipe_versions enable row level security;
alter table public.units enable row level security;
alter table public.list_items enable row level security;
alter table public.friendships enable row level security;
alter table public.shares enable row level security;
alter table public.suggestions enable row level security;
alter table public.app_heartbeat enable row level security;
alter table public.login_attempts enable row level security;

drop policy if exists "profiel lezen" on public.profiles;
create policy "profiel lezen" on public.profiles for select to authenticated
  using (id = (select auth.uid()) or public.knows(id));
drop policy if exists "eigen naam wijzigen" on public.profiles;
create policy "eigen naam wijzigen" on public.profiles for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));

drop policy if exists "boek lezen" on public.books;
create policy "boek lezen" on public.books for select to authenticated
  using (owner = (select auth.uid()) or public.can_read_book(id));
drop policy if exists "boek toevoegen" on public.books;
create policy "boek toevoegen" on public.books for insert to authenticated
  with check (owner = (select auth.uid()));
drop policy if exists "boek wijzigen" on public.books;
create policy "boek wijzigen" on public.books for update to authenticated
  using (owner = (select auth.uid())) with check (owner = (select auth.uid()));
drop policy if exists "boek verwijderen" on public.books;
create policy "boek verwijderen" on public.books for delete to authenticated
  using (owner = (select auth.uid()));

drop policy if exists "recept lezen" on public.recipes;
create policy "recept lezen" on public.recipes for select to authenticated
  using (owner = (select auth.uid()) or public.can_read_recipe(id));
drop policy if exists "recept toevoegen" on public.recipes;
create policy "recept toevoegen" on public.recipes for insert to authenticated
  with check (owner = (select auth.uid()) and public.owns_book(book_id));
drop policy if exists "recept wijzigen" on public.recipes;
create policy "recept wijzigen" on public.recipes for update to authenticated
  using (owner = (select auth.uid())) with check (owner = (select auth.uid()) and public.owns_book(book_id));
drop policy if exists "recept verwijderen" on public.recipes;
create policy "recept verwijderen" on public.recipes for delete to authenticated
  using (owner = (select auth.uid()));

drop policy if exists "versie lezen" on public.recipe_versions;
create policy "versie lezen" on public.recipe_versions for select to authenticated
  using (owner = (select auth.uid()) or public.can_read_recipe(recipe_id));
drop policy if exists "versie toevoegen" on public.recipe_versions;
create policy "versie toevoegen" on public.recipe_versions for insert to authenticated
  with check (owner = (select auth.uid()) and public.owns_recipe(recipe_id)
    and (base_recipe_id is null or public.owns_recipe(base_recipe_id)));
drop policy if exists "versie wijzigen" on public.recipe_versions;
create policy "versie wijzigen" on public.recipe_versions for update to authenticated
  using (owner = (select auth.uid()))
  with check (owner = (select auth.uid()) and public.owns_recipe(recipe_id)
    and (base_recipe_id is null or public.owns_recipe(base_recipe_id)));
drop policy if exists "versie verwijderen" on public.recipe_versions;
create policy "versie verwijderen" on public.recipe_versions for delete to authenticated
  using (owner = (select auth.uid()));

drop policy if exists "eenheid lezen" on public.units;
create policy "eenheid lezen" on public.units for select to authenticated
  using (owner = (select auth.uid()) or public.shares_with_me(owner));
drop policy if exists "eenheid beheren" on public.units;
drop policy if exists "eenheid toevoegen" on public.units;
create policy "eenheid toevoegen" on public.units for insert to authenticated with check (owner = (select auth.uid()));
drop policy if exists "eenheid wijzigen" on public.units;
create policy "eenheid wijzigen" on public.units for update to authenticated
  using (owner = (select auth.uid())) with check (owner = (select auth.uid()));
drop policy if exists "eenheid verwijderen" on public.units;
create policy "eenheid verwijderen" on public.units for delete to authenticated using (owner = (select auth.uid()));

drop policy if exists "eigen lijst" on public.list_items;
create policy "eigen lijst" on public.list_items for all to authenticated
  using (owner = (select auth.uid())) with check (owner = (select auth.uid()));

-- Vriendschappen en gedeelde items ontstaan en veranderen alleen via de functies hieronder.
drop policy if exists "eigen vriendschappen" on public.friendships;
create policy "eigen vriendschappen" on public.friendships for select to authenticated
  using ((select auth.uid()) in (requester, addressee));
drop policy if exists "vriendschap beëindigen" on public.friendships;
create policy "vriendschap beëindigen" on public.friendships for delete to authenticated
  using ((select auth.uid()) in (requester, addressee));
drop policy if exists "eigen gedeelde items" on public.shares;
create policy "eigen gedeelde items" on public.shares for select to authenticated
  using ((select auth.uid()) in (owner, recipient));
drop policy if exists "delen beëindigen" on public.shares;
create policy "delen beëindigen" on public.shares for delete to authenticated
  using ((select auth.uid()) in (owner, recipient));

drop policy if exists "eigen voorstellen" on public.suggestions;
create policy "eigen voorstellen" on public.suggestions for select to authenticated
  using ((select auth.uid()) in (owner, sender));
drop policy if exists "voorstel verwijderen" on public.suggestions;
create policy "voorstel verwijderen" on public.suggestions for delete to authenticated
  using ((select auth.uid()) in (owner, sender));

-- ===================== ACCOUNTS =====================
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, username) values (new.id, trim(new.raw_user_meta_data ->> 'username'));
  return new;
end $$;
drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

create or replace function public.username_available(name text) returns boolean
language sql stable security definer set search_path = '' as $$
  select not exists (select 1 from public.profiles where lower(username) = lower(trim(name)));
$$;

-- Inloggen met gebruikersnaam: geeft het e-mailadres ALLEEN terug als het wachtwoord klopt,
-- zodat niemand e-mailadressen kan opvragen. Na 10 fouten in 15 minuten volgt een pauze.
create or replace function public.resolve_login(name text, password text) returns text
language plpgsql security definer set search_path = '' as $$
declare n text := lower(trim(name)); mail text;
begin
  if length(n) > 30 or length(password) > 200 then return null; end if;
  delete from public.login_attempts where at < now() - interval '1 day';
  if (select count(*) from public.login_attempts a where a.username = n and a.at > now() - interval '15 minutes') >= 10 then
    raise exception 'Te veel pogingen. Probeer het over een kwartier opnieuw, of log in met je e-mailadres.';
  end if;
  select u.email into mail from public.profiles p join auth.users u on u.id = p.id
    where lower(p.username) = n and u.encrypted_password = extensions.crypt(password, u.encrypted_password);
  if mail is null then
    insert into public.login_attempts (username) values (n);
  end if;
  return mail;
end $$;

create or replace function public.delete_account() returns void
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'Niet ingelogd.'; end if;
  delete from auth.users where id = auth.uid();
end $$;

-- ===================== VRIENDEN EN DELEN =====================
-- Zoekt alleen op exacte gebruikersnaam of exact e-mailadres.
create or replace function public.find_user(identifier text) returns uuid
language sql stable security definer set search_path = '' as $$
  select p.id from public.profiles p join auth.users u on u.id = p.id
  where lower(p.username) = lower(trim(identifier)) or lower(u.email) = lower(trim(identifier))
  order by (lower(p.username) = lower(trim(identifier))) desc limit 1;
$$;

create or replace function public.send_friend_request(identifier text) returns text
language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid(); other uuid; f public.friendships;
begin
  if me is null then raise exception 'Niet ingelogd.'; end if;
  other := public.find_user(identifier);
  if other is null then raise exception 'Geen gebruiker gevonden met deze naam of dit e-mailadres.'; end if;
  if other = me then raise exception 'Dit ben je zelf.'; end if;
  select * into f from public.friendships
    where least(requester, addressee) = least(me, other) and greatest(requester, addressee) = greatest(me, other);
  if f.id is null then
    insert into public.friendships (requester, addressee) values (me, other);
    return 'pending';
  elsif f.status = 'pending' and f.addressee = me then
    update public.friendships set status = 'accepted' where id = f.id;
    return 'accepted';
  end if;
  raise exception '%', case f.status when 'accepted' then 'Jullie zijn al vrienden.' else 'Dit verzoek is al verstuurd.' end;
end $$;

create or replace function public.accept_friend(request uuid) returns void
language sql security definer set search_path = '' as $$
  update public.friendships set status = 'accepted' where id = request and addressee = auth.uid();
$$;

create or replace function public.share_item(identifier text, book uuid default null, recipe uuid default null) returns void
language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid(); other uuid; t text;
begin
  if me is null then raise exception 'Niet ingelogd.'; end if;
  if (book is null) = (recipe is null) then raise exception 'Kies een boek of een recept.'; end if;
  if book is not null then select name into t from public.books where id = book and owner = me;
  else select name into t from public.recipes where id = recipe and owner = me; end if;
  if t is null then raise exception 'Je kunt alleen je eigen recepten delen.'; end if;
  other := public.find_user(identifier);
  if other is null then raise exception 'Geen gebruiker gevonden met deze naam of dit e-mailadres.'; end if;
  if other = me then raise exception 'Dit ben je zelf.'; end if;
  begin
    insert into public.shares (owner, recipient, book_id, recipe_id, title) values (me, other, book, recipe, t);
  exception when unique_violation then raise exception 'Dit is al met deze persoon gedeeld.'; end;
end $$;

create or replace function public.accept_share(share uuid) returns void
language sql security definer set search_path = '' as $$
  update public.shares set status = 'accepted' where id = share and recipient = auth.uid();
$$;

create or replace function public.suggest_recipe(book uuid, title text, note text, data jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid(); boss uuid;
begin
  if me is null then raise exception 'Niet ingelogd.'; end if;
  if not public.can_read_book(book) then raise exception 'Dit receptenboek is niet meer met je gedeeld.'; end if;
  if length(data::text) > 300000 then raise exception 'Dit recept is te groot om voor te stellen.'; end if;
  if (select count(*) from public.suggestions g where g.sender = me and g.book_id = book and g.status = 'pending') >= 20 then
    raise exception 'Er staan al 20 voorstellen open voor dit boek.';
  end if;
  select k.owner into boss from public.books k where k.id = book;
  insert into public.suggestions (book_id, owner, sender, title, note, data) values (book, boss, me, title, coalesce(note, ''), data);
end $$;

-- Na het antwoord is de momentopname niet meer nodig.
create or replace function public.answer_suggestion(suggestion uuid, accept boolean) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  update public.suggestions set status = case when accept then 'accepted' else 'declined' end, data = '{}'
    where id = suggestion and owner = auth.uid() and status = 'pending';
  return found;
end $$;

-- ===================== KEEP-ALIVE =====================
create or replace function public.keep_alive() returns timestamptz
language sql security definer set search_path = '' as $$
  update public.app_heartbeat set last_ping = now() where id = 1 returning last_ping;
$$;

-- ===================== RECHTEN =====================
-- Bezoekers zonder account (anon) mogen geen enkele tabel lezen of schrijven.
revoke all on public.profiles, public.books, public.recipes, public.recipe_versions, public.units, public.list_items,
  public.friendships, public.shares, public.suggestions, public.app_heartbeat, public.login_attempts from public, anon, authenticated;
grant usage on schema public to anon, authenticated;
grant select on public.profiles to authenticated;
grant update (username) on public.profiles to authenticated;
grant select, insert, update, delete on public.books, public.recipes, public.recipe_versions, public.units, public.list_items to authenticated;
grant select, delete on public.friendships, public.shares, public.suggestions to authenticated;

revoke execute on function
  public.can_read_book(uuid), public.recipe_shared(uuid), public.can_read_recipe(uuid), public.owns_book(uuid),
  public.owns_recipe(uuid), public.shares_with_me(uuid), public.knows(uuid), public.handle_new_user(),
  public.username_available(text), public.resolve_login(text, text), public.delete_account(), public.find_user(text),
  public.send_friend_request(text), public.accept_friend(uuid), public.share_item(text, uuid, uuid),
  public.accept_share(uuid), public.suggest_recipe(uuid, text, text, jsonb), public.answer_suggestion(uuid, boolean), public.keep_alive()
  from public, anon, authenticated;
grant execute on function public.username_available(text), public.resolve_login(text, text), public.keep_alive() to anon, authenticated;
grant execute on function
  public.can_read_book(uuid), public.can_read_recipe(uuid), public.owns_book(uuid), public.owns_recipe(uuid),
  public.shares_with_me(uuid), public.knows(uuid), public.delete_account(), public.send_friend_request(text),
  public.accept_friend(uuid), public.share_item(text, uuid, uuid), public.accept_share(uuid),
  public.suggest_recipe(uuid, text, text, jsonb), public.answer_suggestion(uuid, boolean) to authenticated;

notify pgrst, 'reload schema';
