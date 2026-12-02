-- Toolkit library inside the portfolio, and invited guests.
--
-- While Airtable and the portfolio run side by side, Airtable stays the master
-- copy of method content. The sync mirrors it here; nobody edits it here yet.
-- Guests are invited by staff. They can read the library and nothing else.

-- 1. More of each method, and whether it is currently published.
alter table public.methods
  add column if not exists summary text,
  add column if not exists suggested_use text,
  add column if not exists contributor_names text[] not null default '{}',
  add column if not exists image_path text,
  add column if not exists image_source_id text,
  add column if not exists document_paths text[] not null default '{}',
  add column if not exists published boolean not null default true;

-- 2. Categories with their descriptions and images.
create table public.method_categories (
  id uuid primary key default gen_random_uuid(),
  airtable_id text unique,
  name text not null unique,
  description text,
  image_path text,
  image_source_id text,
  active boolean not null default true,
  synced_at timestamptz
);
alter table public.method_categories enable row level security;

-- 3. Guests and their invitations.
create table public.guest_invites (
  email text primary key check (email = lower(trim(email))),
  name text not null,
  invited_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '14 days',
  accepted_at timestamptz
);
alter table public.guest_invites enable row level security;

create table public.guests (
  auth_user_id uuid primary key references auth.users (id) on delete cascade,
  name text not null,
  email text not null,
  invited_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now()
);
alter table public.guests enable row level security;

create function public.is_guest()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.guests where auth_user_id = (select auth.uid())
  );
$$;

-- 4. Who reads what. Library content: anyone signed in (students, guests,
-- staff), published methods only unless staff. Guests and invites: staff, and
-- each guest their own row. Nobody writes these tables directly; the sync uses
-- the service role and invitations go through invite_guest().
create policy "methods: signed-in read published" on public.methods
  for select to authenticated
  using (published or (select public.is_staff()));
create policy "method_categories: signed-in read" on public.method_categories
  for select to authenticated
  using (true);
create policy "guests: read own or staff" on public.guests
  for select to authenticated
  using (auth_user_id = (select auth.uid()) or (select public.is_staff()));
create policy "guest_invites: staff read" on public.guest_invites
  for select to authenticated
  using ((select public.is_staff()));

revoke all on public.method_categories, public.guests, public.guest_invites
  from anon, authenticated;
-- Methods are written only by the sync, which uses the service role.
revoke insert, update, delete, truncate on public.methods from authenticated;
grant select on public.method_categories, public.guests, public.guest_invites
  to authenticated;

-- 5. Staff record an invitation before the invite email goes out.
create function public.invite_guest(p_email text, p_name text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_email text := lower(trim(p_email));
begin
  if not public.is_staff() then
    raise exception 'Staff only';
  end if;
  if v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then
    raise exception 'Enter a valid email address';
  end if;
  if p_name is null or length(trim(p_name)) = 0 then
    raise exception 'Enter the guest''s name';
  end if;
  if exists (select 1 from auth.users where lower(email) = v_email) then
    raise exception 'Someone with this email already has an account';
  end if;

  insert into public.guest_invites (email, name, invited_by)
    values (v_email, trim(p_name), (select auth.uid()))
    on conflict (email) do update
      set name = excluded.name,
          invited_by = excluded.invited_by,
          created_at = now(),
          expires_at = now() + interval '14 days',
          accepted_at = null;
end;
$$;

-- 6. When an invited person's account is created, make them a guest instead
-- of a student. The existing sign-up trigger (on_auth_user_created) creates a
-- student and portfolio first; triggers fire in name order, so this one runs
-- after it and removes them again.
do $$
begin
  if not exists (
    select 1 from pg_trigger t
    join pg_class c on c.oid = t.tgrelid
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'auth' and c.relname = 'users'
      and t.tgname = 'on_auth_user_created'
  ) then
    raise exception 'Expected trigger auth.users.on_auth_user_created; check the sign-up trigger before applying';
  end if;
end;
$$;

create function public.handle_invited_guest()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  inv public.guest_invites%rowtype;
begin
  select * into inv from public.guest_invites
    where email = lower(new.email)
      and accepted_at is null
      and expires_at > now();
  if not found then
    return new;
  end if;

  delete from public.portfolios
    where student_id in (select id from public.students where auth_user_id = new.id);
  delete from public.students where auth_user_id = new.id;

  insert into public.guests (auth_user_id, name, email, invited_by)
    values (new.id, inv.name, lower(new.email), inv.invited_by);
  update public.guest_invites set accepted_at = now() where email = inv.email;
  return new;
end;
$$;

create trigger on_auth_user_created_guest
  after insert on auth.users
  for each row execute function public.handle_invited_guest();

-- 7. Who can call what.
revoke execute on function
  public.is_guest(),
  public.invite_guest(text, text),
  public.handle_invited_guest()
  from public, anon, authenticated;
grant execute on function
  public.is_guest(),
  public.invite_guest(text, text)
  to authenticated;
