// Shared set-up for the database tests: an in-memory Postgres with a
// stand-in copy of the live schema as it was before the repo's migrations.
import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'fs';

export async function freshDb() {
  const db = new PGlite();
  await db.exec(`
create role anon nologin; create role authenticated nologin;
create schema auth; create table auth.users(id uuid primary key, email text);
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid',true),'')::uuid $$;
grant usage on schema auth to anon, authenticated; grant usage on schema public to anon, authenticated;
create table public.students(id uuid primary key default gen_random_uuid(), auth_user_id uuid not null, name text not null, email text not null, cohort_year int);
create table public.portfolios(id uuid primary key default gen_random_uuid(), student_id uuid not null references public.students, visibility text not null default 'private', bio text, profile_statement text, updated_at timestamptz default now());
create table public.assessor_links(id uuid primary key default gen_random_uuid(), portfolio_id uuid not null references public.portfolios, token text not null, label text, expires_at timestamptz, created_at timestamptz not null default now());
create table public.journal_entries(id uuid primary key default gen_random_uuid(), portfolio_id uuid not null references public.portfolios, course_title text, title text not null, content jsonb not null default '{}', entry_date date not null default current_date, updated_at timestamptz default now());
create table public.entry_skills(id uuid primary key default gen_random_uuid(), entry_id uuid not null references public.journal_entries, skill_id text not null, skill_name text not null, domain_id text not null, dreyfus_level int not null, reflection text);
create table public.methods(id uuid primary key default gen_random_uuid(), airtable_id text unique, title text not null, category text not null, review_status text not null default 'approved', skill_domain_ids text[] not null default '{}');
create table public.entry_methods(id uuid primary key default gen_random_uuid(), entry_id uuid not null references public.journal_entries, method_id uuid references public.methods, method_name text not null, adaptation_note text);
create table public.channels(id uuid primary key default gen_random_uuid(), name text not null, type text not null default 'public');
create table public.channel_members(id uuid primary key default gen_random_uuid(), channel_id uuid not null references public.channels, student_id uuid not null);
create table public.messages(id uuid primary key default gen_random_uuid(), channel_id uuid not null references public.channels, student_id uuid not null, body text not null);
do $$ declare t text; begin for t in select tablename from pg_tables where schemaname='public' loop execute format('alter table public.%I enable row level security', t); end loop; end $$;
grant all on all tables in schema public to anon, authenticated;
create policy "Students can read own record" on public.students for select using ((select auth.uid())=auth_user_id);
create policy "Students can manage own portfolio" on public.portfolios for all using (student_id=(select s.id from public.students s where s.auth_user_id=(select auth.uid())));
create policy "Cohort members can view cohort portfolios" on public.portfolios for select using (visibility = any(array['cohort','public']));
create policy "Students can manage own assessor links" on public.assessor_links for all using (portfolio_id in (select id from public.portfolios where student_id=(select s.id from public.students s where s.auth_user_id=(select auth.uid()))));
create policy "Anyone can read assessor links by token" on public.assessor_links for select using (true);
create policy "Students can manage own entries" on public.journal_entries for all using (portfolio_id in (select id from public.portfolios where student_id=(select s.id from public.students s where s.auth_user_id=(select auth.uid()))));
create policy "Cohort members can view cohort entries" on public.journal_entries for select using (portfolio_id in (select id from public.portfolios where visibility=any(array['cohort','public'])));
create policy "Cohort members can view cohort entry skills" on public.entry_skills for select using (entry_id in (select je.id from public.journal_entries je join public.portfolios p on p.id=je.portfolio_id where p.visibility=any(array['cohort','public'])));
create policy "Students can manage own entry methods" on public.entry_methods for all using (entry_id in (select je.id from public.journal_entries je join public.portfolios p on p.id=je.portfolio_id where p.student_id=(select s.id from public.students s where s.auth_user_id=(select auth.uid()))));
create policy "Signed-in users read methods" on public.methods for select to authenticated using (true);
create policy "channels: read public or member" on public.channels for select using (type='public');
create policy "messages: read in visible channels" on public.messages for select using (channel_id in (select id from public.channels where type='public'));
create function public.handle_new_user() returns trigger language plpgsql security definer as $f$
begin
  insert into public.students (auth_user_id, name, email) values (new.id, split_part(new.email,'@',1), new.email);
  insert into public.portfolios (student_id) values ((select id from public.students where auth_user_id=new.id));
  return new;
end; $f$;
create trigger on_auth_user_created after insert on auth.users for each row execute function public.handle_new_user();
create function public.update_updated_at() returns trigger language plpgsql as $f$ begin new.updated_at=now(); return new; end; $f$;
`);

  return db;
}

export async function applyMigrations(db, files) {
  for (const f of files) await db.exec(readFileSync(f, 'utf8'));
}

export function harness(db) {
  const as = async (role, uid, sql) => {
    try {
      const r = await db.transaction(async (t) => {
        await t.exec(`set local role ${role}; select set_config('test.uid','${uid || ''}',true);`);
        return await t.query(sql);
      });
      return r.rows;
    } catch (e) { return 'DENIED: ' + e.message.slice(0, 80); }
  };
  const res = [];
  const check = (name, ok, x) => { res.push(!!ok); console.log((ok ? 'PASS ' : 'FAIL ') + name + (ok ? '' : '  -> ' + JSON.stringify(x))); };
  const done = () => { console.log(`\n${res.filter(Boolean).length}/${res.length} passed`); process.exit(res.every(Boolean) ? 0 : 1); };
  return { as, check, denied: (r) => typeof r === 'string', done };
}
