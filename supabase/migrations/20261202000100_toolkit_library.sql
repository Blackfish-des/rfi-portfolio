-- Toolkit library inside the portfolio, and access by invitation only.
--
-- While Airtable and the portfolio run side by side, Airtable stays the master
-- copy of method content. The sync mirrors it here; nobody edits it here yet.
--
-- Nobody signs themselves up. Staff invite RFI students and guests by email.
-- Students get a portfolio. Guests can read the library and nothing else.
-- An account created without an invitation gets no access.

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

-- 3. Invitations, and guests.
create table public.invites (
  email text primary key check (email = lower(trim(email))),
  name text not null,
  role text not null check (role in ('student', 'guest')),
  invited_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '14 days',
  accepted_at timestamptz
);
alter table public.invites enable row level security;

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
-- the service role and invitations go through invite_person().
create policy "methods: signed-in read published" on public.methods
  for select to authenticated
  using (published or (select public.is_staff()));
create policy "method_categories: signed-in read" on public.method_categories
  for select to authenticated
  using (true);
create policy "guests: read own or staff" on public.guests
  for select to authenticated
  using (auth_user_id = (select auth.uid()) or (select public.is_staff()));
create policy "invites: staff read" on public.invites
  for select to authenticated
  using ((select public.is_staff()));

revoke all on public.method_categories, public.guests, public.invites
  from anon, authenticated;
grant select on public.method_categories, public.guests, public.invites
  to authenticated;
-- Methods are written only by the sync, which uses the service role.
revoke insert, update, delete, truncate on public.methods from authenticated;

-- 5. Staff record an invitation before the invite email goes out.
create function public.invite_person(p_email text, p_name text, p_role text)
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
  if p_role not in ('student', 'guest') then
    raise exception 'Invite as a student or a guest';
  end if;
  if v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then
    raise exception 'Enter a valid email address';
  end if;
  if p_name is null or length(trim(p_name)) = 0 then
    raise exception 'Enter the person''s name';
  end if;
  if exists (select 1 from auth.users where lower(email) = v_email) then
    raise exception 'Someone with this email already has an account';
  end if;

  insert into public.invites (email, name, role, invited_by)
    values (v_email, trim(p_name), p_role, (select auth.uid()))
    on conflict (email) do update
      set name = excluded.name,
          role = excluded.role,
          invited_by = excluded.invited_by,
          created_at = now(),
          expires_at = now() + interval '14 days',
          accepted_at = null;
end;
$$;

-- 6. When an account is created, apply the invitation. The existing sign-up
-- trigger (on_auth_user_created) creates a student and portfolio first;
-- triggers fire in name order, so this one runs after it.
--   student invitation: keep the student, use the name staff entered
--   guest invitation:   remove the student and portfolio, add a guest
--   no invitation:      remove the student and portfolio; the account has no
--                       access until staff invite that email
-- Only new accounts are affected. Existing students keep their access.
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

create function public.apply_invite()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  inv public.invites%rowtype;
  v_invited boolean;
begin
  select * into inv from public.invites
    where email = lower(new.email)
      and accepted_at is null
      and expires_at > now();
  v_invited := found;

  if v_invited and inv.role = 'student' then
    update public.students set name = inv.name where auth_user_id = new.id;
  else
    delete from public.portfolios
      where student_id in (select id from public.students where auth_user_id = new.id);
    delete from public.students where auth_user_id = new.id;
  end if;

  if v_invited and inv.role = 'guest' then
    insert into public.guests (auth_user_id, name, email, invited_by)
      values (new.id, inv.name, lower(new.email), inv.invited_by);
  end if;

  if v_invited then
    update public.invites set accepted_at = now() where email = inv.email;
  end if;
  return new;
end;
$$;

create trigger on_auth_user_created_invite
  after insert on auth.users
  for each row execute function public.apply_invite();

-- 7. Who can call what.
revoke execute on function
  public.is_guest(),
  public.invite_person(text, text, text),
  public.apply_invite()
  from public, anon, authenticated;
grant execute on function
  public.is_guest(),
  public.invite_person(text, text, text)
  to authenticated;
