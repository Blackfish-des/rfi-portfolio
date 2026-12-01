// Tests the method mastery migration against a throwaway in-memory Postgres,
// using a stand-in copy of the tables it depends on. It never touches the live
// database. Run from the repo root:
//   npm i --no-save @electric-sql/pglite@0.2.17
//   node supabase/tests/method-mastery.test.mjs
import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'fs';

const MIGRATIONS = [
  'supabase/migrations/20261106003128_tighten_sharing_access.sql',
  'supabase/migrations/20261202000000_method_mastery.sql',
];
const A = '11111111-1111-1111-1111-111111111111'; // student
const B = '22222222-2222-2222-2222-222222222222'; // another student
const S = '33333333-3333-3333-3333-333333333333'; // staff member
const db = new PGlite();

// Stand-in for the live schema before these migrations.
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

// People, methods and entries.
await db.exec(`
insert into auth.users values ('${A}','ana@x.org'),('${B}','ben@x.org'),('${S}','sam@x.org');
insert into public.methods(airtable_id,title,category) values ('rec1','Iceberg Model','Systems Thinking'),('rec2','Backcasting','Speculative Futures');
insert into public.journal_entries(portfolio_id,title,content)
  select p.id, t.title, '{"text":"body"}' from public.portfolios p join public.students s on s.id=p.student_id,
  (values ('A-iceberg'),('A-other')) t(title) where s.auth_user_id='${A}';
insert into public.journal_entries(portfolio_id,title) select p.id,'B-iceberg' from public.portfolios p join public.students s on s.id=p.student_id where s.auth_user_id='${B}';
insert into public.entry_methods(entry_id,method_id,method_name,adaptation_note)
  select e.id, m.id, m.title, 'ran it with locals' from public.journal_entries e, public.methods m
  where m.title='Iceberg Model' and e.title in ('A-iceberg','B-iceberg');
`);

for (const f of MIGRATIONS) await db.exec(readFileSync(f, 'utf8'));
await db.exec(`insert into public.staff(auth_user_id,name) values ('${S}','Sam Staff')`);

const id = async (sql) => (await db.query(sql)).rows[0]?.id;
const iceberg = await id("select id from public.methods where title='Iceberg Model'");
const backcast = await id("select id from public.methods where title='Backcasting'");
const aIce = await id("select id from public.journal_entries where title='A-iceberg'");
const aOther = await id("select id from public.journal_entries where title='A-other'");
const bIce = await id("select id from public.journal_entries where title='B-iceberg'");

const as = async (role, uid, sql) => {
  try {
    const r = await db.transaction(async (t) => {
      await t.exec(`set local role ${role}; select set_config('test.uid','${uid || ''}',true);`);
      return await t.query(sql);
    });
    return r.rows;
  } catch (e) { return 'DENIED: ' + e.message.slice(0, 80); }
};
const denied = (r) => typeof r === 'string';
const res = [];
const check = (name, ok, x) => { res.push(!!ok); console.log((ok ? 'PASS ' : 'FAIL ') + name + (ok ? '' : '  -> ' + JSON.stringify(x))); };
const levelOf = async (uid, m) => (await as('authenticated', uid, `select level from public.method_levels where method_id='${m}'`))[0]?.level ?? null;

// Categories carried over.
check('existing methods get their category in the new list',
  (await db.query("select categories from public.methods where title='Backcasting'")).rows[0].categories[0] === 'Speculative Futures');

// Students set levels 1 and 2.
check('student sets Encountered', !denied(await as('authenticated', A, `select public.set_method_level('${backcast}',1::smallint)`)));
check('student raises to Practised', !denied(await as('authenticated', A, `select public.set_method_level('${iceberg}',2::smallint)`)) && (await levelOf(A, iceberg)) === 2);
check('student cannot set Adapted directly', denied(await as('authenticated', A, `select public.set_method_level('${iceberg}',3::smallint)`)));
check('student clears a level they set', !denied(await as('authenticated', A, `select public.set_method_level('${backcast}',null)`)) && (await levelOf(A, backcast)) === null);

// No direct writes to the tables.
check('no direct insert into method_levels', denied(await as('authenticated', A, `insert into public.method_levels values ((select public.current_student_id()),'${iceberg}',4,now())`)));
check('no direct update of method_levels', denied(await as('authenticated', A, `update public.method_levels set level=4`)));
check('no direct insert into requests', denied(await as('authenticated', A, `insert into public.method_level_requests(student_id,method_id,level,note,evidence_entry_ids) values ((select public.current_student_id()),'${iceberg}',4,'x',array['${aIce}']::uuid[])`)));
check('student cannot add themselves as staff', denied(await as('authenticated', A, `insert into public.staff values ('${A}','me',now())`)));

// Requests need valid evidence.
const req = (uid, m, lvl, note, ids) => as('authenticated', uid, `select public.request_method_level('${m}',${lvl}::smallint,${note === null ? 'null' : `'${note}'`},array[${ids.map((x) => `'${x}'`).join(',')}]::uuid[]) id`);
check('request refused without a note', denied(await req(A, iceberg, 3, '', [aIce])));
check('request refused without evidence', denied(await req(A, iceberg, 3, 'why', [])));
check('request refused with an entry that does not tag the method', denied(await req(A, iceberg, 3, 'why', [aOther])));
check('request refused with another student entry', denied(await req(A, iceberg, 3, 'why', [bIce])));
check('request for level 2 refused', denied(await req(A, iceberg, 2, 'why', [aIce])));
const made = await req(A, iceberg, 3, 'Adapted for a river site', [aIce]);
const reqId = made[0]?.id;
check('valid request for Adapted accepted', !!reqId, made);
check('second pending request for the same method refused', denied(await req(A, iceberg, 4, 'again', [aIce])));

// Privacy around requests.
const bSees = await as('authenticated', B, 'select count(*)::int n from public.method_level_requests');
check('another student cannot see the request', bSees[0].n === 0, bSees);
check('another student cannot list the staff queue', denied(await as('authenticated', B, 'select * from public.list_pending_method_level_requests()')));
check('another student cannot read the evidence', denied(await as('authenticated', B, `select * from public.get_method_level_evidence('${reqId}')`)));
check('student cannot confirm their own request', denied(await as('authenticated', A, `select public.decide_method_level_request('${reqId}',true,null)`)));
check('signed-out visitor cannot call the functions', denied(await as('anon', '', `select public.set_method_level('${iceberg}',1::smallint)`)));

// Staff view.
const queue = await as('authenticated', S, 'select * from public.list_pending_method_level_requests()');
check('staff see the request with name, method and current level', !denied(queue) && queue.length === 1 && queue[0].student_name === 'ana' && queue[0].method_title === 'Iceberg Model' && queue[0].current_level === 2, queue);
const ev = await as('authenticated', S, `select * from public.get_method_level_evidence('${reqId}')`);
check('staff see only the attached entry, with its method note', !denied(ev) && ev.length === 1 && ev[0].title === 'A-iceberg' && ev[0].adaptation_note === 'ran it with locals', ev);
const staffEntries = await as('authenticated', S, 'select count(*)::int n from public.journal_entries');
check('staff cannot read journal entries directly', staffEntries[0].n === 0, staffEntries);
check('declining needs a reason', denied(await as('authenticated', S, `select public.decide_method_level_request('${reqId}',false,'')`)));

// Confirm.
check('staff confirm', !denied(await as('authenticated', S, `select public.decide_method_level_request('${reqId}',true,'Clear reasoning')`)));
check('student now holds Adapted', (await levelOf(A, iceberg)) === 3);
check('evidence closed once decided', (await as('authenticated', S, `select * from public.get_method_level_evidence('${reqId}')`)).length === 0);
check('request cannot be decided twice', denied(await as('authenticated', S, `select public.decide_method_level_request('${reqId}',false,'no')`)));
check('student cannot lower a confirmed level', denied(await as('authenticated', A, `select public.set_method_level('${iceberg}',1::smallint)`)));
check('student cannot request a level they hold', denied(await req(A, iceberg, 3, 'again', [aIce])));

// Decline and withdraw.
const r2 = (await req(A, iceberg, 4, 'Led a workshop', [aIce]))[0].id;
check('staff decline with a reason', !denied(await as('authenticated', S, `select public.decide_method_level_request('${r2}',false,'Add facilitation notes')`)));
const after = await as('authenticated', A, `select status, decision_note from public.method_level_requests where id='${r2}'`);
check('student sees the decision and reason; level unchanged', after[0].status === 'declined' && after[0].decision_note === 'Add facilitation notes' && (await levelOf(A, iceberg)) === 3, after);
const r3 = (await req(A, iceberg, 4, 'Led a second workshop', [aIce]))[0].id;
check('student withdraws a pending request', !denied(await as('authenticated', A, `select public.withdraw_method_level_request('${r3}')`)));
check('withdrawn request leaves the staff queue', (await as('authenticated', S, 'select * from public.list_pending_method_level_requests()')).length === 0);

// Withdrawn evidence: an entry moved out of the portfolio is no longer shown.
const r4 = (await req(A, iceberg, 4, 'Third try', [aIce]))[0].id;
await db.exec(`update public.journal_entries set portfolio_id=(select p.id from public.portfolios p join public.students s on s.id=p.student_id where s.auth_user_id='${B}') where id='${aIce}'`);
check('evidence that no longer belongs to the student is not shown', (await as('authenticated', S, `select * from public.get_method_level_evidence('${r4}')`)).length === 0);

// Earlier access rules still hold.
check('signed-out visitor still has no table access', denied(await as('anon', '', 'select count(*) from public.method_levels')));

console.log(`\n${res.filter(Boolean).length}/${res.length} passed`);
process.exit(res.every(Boolean) ? 0 : 1);
