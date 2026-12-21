-- Method mastery against the Regenerative Futures Toolkit.
--
-- Each student holds one level per Toolkit method:
--   1 Encountered  read about it or saw it demonstrated
--   2 Practised    used it in course work, following the guide
--   3 Adapted      changed it for a new context, with reasons
--   4 Led          facilitated it with others, or taught it
--
-- Students set levels 1 and 2 themselves. Levels 3 and 4 need a request with
-- linked journal entries as evidence, and a staff member confirms or declines.
-- Staff see only the entries a student attaches to a pending request.
-- All writes go through the functions below; no table can be written directly.

-- 1. Toolkit methods can sit in more than one category.
alter table public.methods
  add column if not exists categories text[] not null default '{}';
update public.methods
  set categories = array[category]
  where categories = '{}';

-- 2. Staff who can confirm levels. Added by an administrator, not by sign-up.
create table public.staff (
  auth_user_id uuid primary key references auth.users (id) on delete cascade,
  name text not null,
  created_at timestamptz not null default now()
);
alter table public.staff enable row level security;
create policy "staff: read own row" on public.staff
  for select to authenticated
  using (auth_user_id = (select auth.uid()));

create function public.is_staff()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.staff where auth_user_id = (select auth.uid())
  );
$$;

create function public.current_student_id()
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select id from public.students where auth_user_id = (select auth.uid());
$$;

-- 3. Current level per student per method.
create table public.method_levels (
  student_id uuid not null references public.students (id) on delete cascade,
  method_id uuid not null references public.methods (id) on delete cascade,
  level smallint not null check (level between 1 and 4),
  updated_at timestamptz not null default now(),
  primary key (student_id, method_id)
);
alter table public.method_levels enable row level security;
create policy "method_levels: student reads own" on public.method_levels
  for select to authenticated
  using (student_id = (select public.current_student_id()));
create policy "method_levels: staff read" on public.method_levels
  for select to authenticated
  using ((select public.is_staff()));

-- 4. Requests for Adapted or Led, with the evidence the student chose.
create table public.method_level_requests (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.students (id) on delete cascade,
  method_id uuid not null references public.methods (id) on delete cascade,
  level smallint not null check (level in (3, 4)),
  note text not null check (length(trim(note)) > 0),
  evidence_entry_ids uuid[] not null check (cardinality(evidence_entry_ids) > 0),
  status text not null default 'pending'
    check (status in ('pending', 'confirmed', 'declined', 'withdrawn')),
  created_at timestamptz not null default now(),
  decided_by uuid references auth.users (id) on delete set null,
  decided_at timestamptz,
  decision_note text
);
create unique index method_level_requests_one_pending
  on public.method_level_requests (student_id, method_id)
  where status = 'pending';
alter table public.method_level_requests enable row level security;
create policy "method_level_requests: student reads own" on public.method_level_requests
  for select to authenticated
  using (student_id = (select public.current_student_id()));
create policy "method_level_requests: staff read" on public.method_level_requests
  for select to authenticated
  using ((select public.is_staff()));

-- Read only for signed-in users; nothing for signed-out visitors.
revoke all on public.staff, public.method_levels, public.method_level_requests
  from anon, authenticated;
grant select on public.staff, public.method_levels, public.method_level_requests
  to authenticated;

-- 5. Students set Encountered or Practised, or clear a level they set.
-- A level staff confirmed can't be lowered or cleared this way.
create function public.set_method_level(p_method_id uuid, p_level smallint)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_student uuid := public.current_student_id();
  v_current smallint;
begin
  if v_student is null then
    raise exception 'Not a student';
  end if;
  if p_level is not null and p_level not in (1, 2) then
    raise exception 'Students set Encountered or Practised. Adapted and Led need a request.';
  end if;
  if not exists (select 1 from public.methods where id = p_method_id) then
    raise exception 'Unknown method';
  end if;

  select level into v_current from public.method_levels
    where student_id = v_student and method_id = p_method_id;
  if v_current >= 3 then
    raise exception 'This level was confirmed by staff';
  end if;

  if p_level is null then
    delete from public.method_levels
      where student_id = v_student and method_id = p_method_id;
  else
    insert into public.method_levels (student_id, method_id, level)
      values (v_student, p_method_id, p_level)
      on conflict (student_id, method_id)
      do update set level = excluded.level, updated_at = now();
  end if;
end;
$$;

-- 6. Students ask for Adapted or Led. Every evidence entry must be theirs and
-- must tag this method.
create function public.request_method_level(
  p_method_id uuid,
  p_level smallint,
  p_note text,
  p_entry_ids uuid[]
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_student uuid := public.current_student_id();
  v_current smallint;
  v_valid int;
  v_id uuid;
begin
  if v_student is null then
    raise exception 'Not a student';
  end if;
  if p_level not in (3, 4) then
    raise exception 'Requests are for Adapted or Led';
  end if;
  if p_note is null or length(trim(p_note)) = 0 then
    raise exception 'Explain what the evidence shows';
  end if;
  if p_entry_ids is null or cardinality(p_entry_ids) = 0 then
    raise exception 'Attach at least one journal entry';
  end if;

  select level into v_current from public.method_levels
    where student_id = v_student and method_id = p_method_id;
  if v_current >= p_level then
    raise exception 'You already hold this level';
  end if;

  select count(distinct e.id) into v_valid
  from public.journal_entries e
  join public.portfolios p on p.id = e.portfolio_id
  join public.entry_methods em on em.entry_id = e.id
  where e.id = any (p_entry_ids)
    and p.student_id = v_student
    and em.method_id = p_method_id;
  if v_valid <> (select count(distinct x) from unnest(p_entry_ids) x) then
    raise exception 'Each evidence entry must be yours and tag this method';
  end if;

  insert into public.method_level_requests
    (student_id, method_id, level, note, evidence_entry_ids)
    values (v_student, p_method_id, p_level, trim(p_note),
            array(select distinct x from unnest(p_entry_ids) x))
    returning id into v_id;
  return v_id;
end;
$$;

create function public.withdraw_method_level_request(p_request_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.method_level_requests
    set status = 'withdrawn', decided_at = now()
    where id = p_request_id
      and student_id = public.current_student_id()
      and status = 'pending';
  if not found then
    raise exception 'No pending request to withdraw';
  end if;
end;
$$;

-- 7. Staff queue, evidence and decisions.
create function public.list_pending_method_level_requests()
returns table (
  id uuid,
  student_name text,
  method_title text,
  current_level smallint,
  level smallint,
  note text,
  evidence_count int,
  created_at timestamptz
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.is_staff() then
    raise exception 'Staff only';
  end if;
  return query
    select r.id, s.name, m.title, ml.level, r.level, r.note,
           cardinality(r.evidence_entry_ids), r.created_at
    from public.method_level_requests r
    join public.students s on s.id = r.student_id
    join public.methods m on m.id = r.method_id
    left join public.method_levels ml
      on ml.student_id = r.student_id and ml.method_id = r.method_id
    where r.status = 'pending'
    order by r.created_at;
end;
$$;

-- Only while the request is pending, only the attached entries, and only if
-- they still belong to the student.
create function public.get_method_level_evidence(p_request_id uuid)
returns table (
  entry_id uuid,
  title text,
  entry_date date,
  content jsonb,
  adaptation_note text
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.is_staff() then
    raise exception 'Staff only';
  end if;
  return query
    select e.id, e.title, e.entry_date, e.content,
           (select em.adaptation_note from public.entry_methods em
             where em.entry_id = e.id and em.method_id = r.method_id
             limit 1)
    from public.method_level_requests r
    join public.journal_entries e on e.id = any (r.evidence_entry_ids)
    join public.portfolios p on p.id = e.portfolio_id and p.student_id = r.student_id
    where r.id = p_request_id
      and r.status = 'pending'
    order by e.entry_date;
end;
$$;

create function public.decide_method_level_request(
  p_request_id uuid,
  p_confirm boolean,
  p_note text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  r public.method_level_requests%rowtype;
begin
  if not public.is_staff() then
    raise exception 'Staff only';
  end if;

  select * into r from public.method_level_requests
    where id = p_request_id and status = 'pending'
    for update;
  if not found then
    raise exception 'No pending request';
  end if;
  if r.student_id = public.current_student_id() then
    raise exception 'Staff cannot decide their own request';
  end if;
  if not p_confirm and (p_note is null or length(trim(p_note)) = 0) then
    raise exception 'Say why the request is declined';
  end if;

  update public.method_level_requests
    set status = case when p_confirm then 'confirmed' else 'declined' end,
        decided_by = (select auth.uid()),
        decided_at = now(),
        decision_note = nullif(trim(coalesce(p_note, '')), '')
    where id = p_request_id;

  if p_confirm then
    insert into public.method_levels (student_id, method_id, level)
      values (r.student_id, r.method_id, r.level)
      on conflict (student_id, method_id)
      do update set level = greatest(public.method_levels.level, excluded.level),
                    updated_at = now();
  end if;
end;
$$;

-- 8. Who can call what.
revoke execute on function
  public.is_staff(),
  public.current_student_id(),
  public.set_method_level(uuid, smallint),
  public.request_method_level(uuid, smallint, text, uuid[]),
  public.withdraw_method_level_request(uuid),
  public.list_pending_method_level_requests(),
  public.get_method_level_evidence(uuid),
  public.decide_method_level_request(uuid, boolean, text)
  from public, anon;
grant execute on function
  public.is_staff(),
  public.current_student_id(),
  public.set_method_level(uuid, smallint),
  public.request_method_level(uuid, smallint, text, uuid[]),
  public.withdraw_method_level_request(uuid),
  public.list_pending_method_level_requests(),
  public.get_method_level_evidence(uuid),
  public.decide_method_level_request(uuid, boolean, text)
  to authenticated;
