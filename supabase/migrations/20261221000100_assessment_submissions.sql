-- Putting work forward for assessment.
--
-- The portfolio holds work from every RFI course. A student chooses the
-- journal entries they put forward for one course and says what they show.
-- Submitting takes a copy of each entry, so later edits don't change what
-- staff assess. Staff see only that copy, never the rest of the journal.
--
-- A student can withdraw a submission until staff respond, which removes it
-- from staff view. Once staff respond, the submission and feedback are kept.
-- There is no grade here: who assesses and on what scale is set per course.
-- All writes go through the functions below; no table can be written directly.

create table public.submissions (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.students (id) on delete cascade,
  course_title text not null check (length(trim(course_title)) between 1 and 200),
  statement text not null check (length(trim(statement)) between 1 and 5000),
  status text not null default 'submitted'
    check (status in ('submitted', 'responded', 'withdrawn')),
  submitted_at timestamptz not null default now(),
  responded_by uuid references auth.users (id) on delete set null,
  responded_at timestamptz,
  feedback text
);
-- One open submission per course at a time.
create unique index submissions_one_open
  on public.submissions (student_id, lower(course_title))
  where status = 'submitted';
create index submissions_status on public.submissions (status, submitted_at);

-- The copy staff assess. entry_id only links back to the live entry; the copy
-- stays if the student later deletes that entry.
create table public.submission_entries (
  submission_id uuid not null references public.submissions (id) on delete cascade,
  position smallint not null,
  entry_id uuid references public.journal_entries (id) on delete set null,
  title text not null,
  entry_date date not null,
  content jsonb not null,
  ai_use_notes text,
  skills jsonb not null default '[]',
  methods jsonb not null default '[]',
  primary key (submission_id, position)
);
create index submission_entries_entry on public.submission_entries (entry_id);

alter table public.submissions enable row level security;
alter table public.submission_entries enable row level security;

create policy "submissions: student reads own" on public.submissions
  for select to authenticated
  using (student_id = (select public.current_student_id()));
create policy "submissions: staff read unless withdrawn" on public.submissions
  for select to authenticated
  using (status <> 'withdrawn' and (select public.is_staff()));
-- Visible exactly when the submission itself is visible to the reader.
create policy "submission_entries: read with submission" on public.submission_entries
  for select to authenticated
  using (submission_id in (select id from public.submissions));

revoke all on public.submissions, public.submission_entries from anon, authenticated;
grant select on public.submissions, public.submission_entries to authenticated;

create function public.submit_for_assessment(
  p_course_title text,
  p_statement text,
  p_entry_ids uuid[]
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_student uuid := public.current_student_id();
  v_course text := trim(coalesce(p_course_title, ''));
  v_id uuid;
  v_wanted int;
  v_copied int;
begin
  if v_student is null then
    raise exception 'Not a student';
  end if;
  if v_course = '' then
    raise exception 'Say which course this is for';
  end if;
  if length(trim(coalesce(p_statement, ''))) = 0 then
    raise exception 'Say what this work shows';
  end if;
  select count(distinct x) into v_wanted from unnest(p_entry_ids) x;
  if v_wanted = 0 then
    raise exception 'Choose at least one journal entry';
  end if;
  if exists (
    select 1 from public.submissions
    where student_id = v_student and status = 'submitted'
      and lower(course_title) = lower(v_course)
  ) then
    raise exception 'You already have work waiting for this course. Withdraw it first to change it.';
  end if;

  insert into public.submissions (student_id, course_title, statement)
    values (v_student, v_course, trim(p_statement))
    returning id into v_id;

  insert into public.submission_entries
    (submission_id, position, entry_id, title, entry_date, content, ai_use_notes, skills, methods)
  select v_id, row_number() over (order by c.first_pos), e.id, e.title, e.entry_date,
         e.content, e.ai_use_notes,
         coalesce((select jsonb_agg(jsonb_build_object(
             'skill_name', s.skill_name, 'domain_id', s.domain_id,
             'dreyfus_level', s.dreyfus_level, 'reflection', s.reflection)
             order by s.skill_name)
           from public.entry_skills s where s.entry_id = e.id), '[]'),
         coalesce((select jsonb_agg(jsonb_build_object(
             'method_name', m.method_name, 'adaptation_note', m.adaptation_note)
             order by m.method_name)
           from public.entry_methods m where m.entry_id = e.id), '[]')
  from (select x, min(ord) as first_pos
        from unnest(p_entry_ids) with ordinality u(x, ord) group by x) c
  join public.journal_entries e on e.id = c.x
  join public.portfolios p on p.id = e.portfolio_id and p.student_id = v_student;

  get diagnostics v_copied = row_count;
  if v_copied <> v_wanted then
    raise exception 'Each entry must be your own';
  end if;
  return v_id;
end;
$$;

create function public.withdraw_submission(p_submission_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.submissions set status = 'withdrawn'
    where id = p_submission_id
      and student_id = public.current_student_id()
      and status = 'submitted';
  if not found then
    raise exception 'Nothing to withdraw. Staff may have already responded.';
  end if;
end;
$$;

create function public.respond_to_submission(p_submission_id uuid, p_feedback text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_student uuid;
begin
  if not public.is_staff() then
    raise exception 'Staff only';
  end if;
  if length(trim(coalesce(p_feedback, ''))) = 0 then
    raise exception 'Write feedback for the student';
  end if;
  select student_id into v_student from public.submissions
    where id = p_submission_id and status = 'submitted' for update;
  if not found then
    raise exception 'This submission is no longer open';
  end if;
  if v_student = public.current_student_id() then
    raise exception 'Staff cannot respond to their own work';
  end if;
  update public.submissions
    set status = 'responded', feedback = trim(p_feedback),
        responded_by = (select auth.uid()), responded_at = now()
    where id = p_submission_id;
end;
$$;

-- Staff can't read the students table, so names come through here.
create function public.list_submissions()
returns table (
  id uuid,
  student_name text,
  course_title text,
  status text,
  entry_count int,
  submitted_at timestamptz,
  responded_at timestamptz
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
    select s.id, st.name, s.course_title, s.status,
           (select count(*)::int from public.submission_entries e where e.submission_id = s.id),
           s.submitted_at, s.responded_at
    from public.submissions s
    join public.students st on st.id = s.student_id
    where s.status <> 'withdrawn'
    order by (s.status = 'submitted') desc,
             case when s.status = 'submitted' then s.submitted_at end,
             s.responded_at desc;
end;
$$;

revoke execute on function
  public.submit_for_assessment(text, text, uuid[]),
  public.withdraw_submission(uuid),
  public.respond_to_submission(uuid, text),
  public.list_submissions()
  from public, anon;
grant execute on function
  public.submit_for_assessment(text, text, uuid[]),
  public.withdraw_submission(uuid),
  public.respond_to_submission(uuid, text),
  public.list_submissions()
  to authenticated;
