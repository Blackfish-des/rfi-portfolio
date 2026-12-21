-- Close older rules that would let someone get around invitation-only access.
--
-- 1. Any signed-in account could create its own student record, so a guest or
--    an uninvited account could give itself a portfolio. Student records now
--    come only from the sign-up trigger, which runs with its own rights.
drop policy if exists "Students can insert own record" on public.students;
revoke insert, delete, truncate on public.students from anon, authenticated;

-- 2. An older rule let every signed-in user read every method, including ones
--    no longer published. "methods: signed-in read published" replaces it.
drop policy if exists "Authenticated users can read methods" on public.methods;

-- 3. Public channels hold student messages. Guests read the library only, so
--    channels need a student or staff account. The rule on messages looks
--    channels up through this one, so it closes too.
alter policy "channels: read public or member" on public.channels
  using (
    (type = 'public'
      and ((select public.current_student_id()) is not null or (select public.is_staff())))
    or id in (
      select channel_id from public.channel_members
      where student_id = (select public.current_student_id())
    )
  );
