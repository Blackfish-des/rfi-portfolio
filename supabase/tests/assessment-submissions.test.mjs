// Tests the invitation-gap and assessment migrations against a throwaway
// in-memory Postgres. It never touches the live database. From the repo root:
//   npm i --no-save @electric-sql/pglite@0.2.17
//   node supabase/tests/assessment-submissions.test.mjs
import { freshDb, applyMigrations, harness } from './helpers.mjs';

const A = '11111111-1111-1111-1111-111111111111';
const B = '22222222-2222-2222-2222-222222222222';
const STAFF = '33333333-3333-3333-3333-333333333333';
const GUEST = '44444444-4444-4444-4444-444444444444';
const NOBODY = '55555555-5555-5555-5555-555555555555';

const db = await freshDb();
// Rules the live database has that the shared stand-in schema doesn't.
await db.exec(`
alter table public.journal_entries add column ai_use_notes text;
create policy "Students can insert own record" on public.students for insert with check ((select auth.uid())=auth_user_id);
drop policy "Signed-in users read methods" on public.methods;
create policy "Authenticated users can read methods" on public.methods for select to authenticated using (true);
insert into auth.users values ('${A}','a@x.org'),('${B}','b@x.org'),('${STAFF}','s@x.org');
`);
await applyMigrations(db, [
  'supabase/migrations/20261106003128_tighten_sharing_access.sql',
  'supabase/migrations/20261221013537_method_mastery.sql',
  'supabase/migrations/20261221013637_toolkit_library.sql',
]);
await db.exec(`
delete from public.portfolios where student_id in (select id from public.students where auth_user_id='${STAFF}');
delete from public.students where auth_user_id='${STAFF}';
insert into public.staff values ('${STAFF}','Sam');
insert into public.invites (email,name,role) values ('g@x.org','Gia','guest');
insert into auth.users values ('${GUEST}','g@x.org'),('${NOBODY}','n@x.org');
insert into public.methods(airtable_id,title,category,published) values ('r1','Shown','Systems Thinking',true),('r2','Hidden','Systems Thinking',false);
insert into public.channels(id,name) values ('99999999-9999-9999-9999-999999999999','General');
insert into public.messages(channel_id,student_id,body) select '99999999-9999-9999-9999-999999999999',id,'hi' from public.students where auth_user_id='${A}';
insert into public.journal_entries(id,portfolio_id,title,content,ai_use_notes) select ('aaaaaaaa-0000-0000-0000-00000000000'||n)::uuid, p.id, 'A'||n, '{"v":1}', 'trace'||n from generate_series(1,3) n, public.portfolios p join public.students s on s.id=p.student_id where s.auth_user_id='${A}';
insert into public.journal_entries(id,portfolio_id,title) select 'bbbbbbbb-0000-0000-0000-000000000001', p.id, 'B1' from public.portfolios p join public.students s on s.id=p.student_id where s.auth_user_id='${B}';
insert into public.entry_skills(entry_id,skill_id,skill_name,domain_id,dreyfus_level) values ('aaaaaaaa-0000-0000-0000-000000000001','k','Eco-Literacy','earth-systems',3);
insert into public.entry_methods(entry_id,method_name) values ('aaaaaaaa-0000-0000-0000-000000000001','Shown');
`);
const { as, check, denied, done } = harness(db);
const E = (n) => `aaaaaaaa-0000-0000-0000-00000000000${n}`;
const selfInsert = (u) => `insert into public.students(auth_user_id,name,email) values ('${u}','Me','${u}@x.org') returning id`;

// The gap is real before the migration (rolled back, so nothing is kept).
await db.exec('begin'); await db.exec(`set local role authenticated; select set_config('test.uid','${NOBODY}',true);`);
let gap = false; try { await db.query(selfInsert(NOBODY)); gap = true; } catch {} await db.exec('rollback');
check('before: uninvited account could make itself a student', gap);

await applyMigrations(db, [
  'supabase/migrations/20261221013754_close_invitation_gaps.sql',
  'supabase/migrations/20261221013817_assessment_submissions.sql',
]);
let r;
for (const [n, u] of [['uninvited account', NOBODY], ['guest', GUEST]]) {
  check(`${n} cannot make itself a student`, denied(r = await as('authenticated', u, selfInsert(u))), r);
  r = await as('authenticated', u, 'select * from public.messages'); check(`${n} reads no student messages`, r.length === 0, r);
  r = await as('authenticated', u, 'select * from public.channels'); check(`${n} reads no channels`, r.length === 0, r);
}
r = await as('authenticated', B, 'select * from public.messages'); check('students still read public channels', r.length === 1, r);
r = await as('authenticated', A, 'select title from public.methods'); check('students read published methods only', r.length === 1 && r[0].title === 'Shown', r);
await db.exec(`insert into public.invites (email,name,role) values ('new@x.org','New Student','student'); insert into auth.users values ('66666666-6666-6666-6666-666666666666','new@x.org');`);
r = await db.query(`select name from public.students where email='new@x.org'`); check('invited students still get a record', r.rows[0]?.name === 'New Student', r.rows);

const submit = (ids, course = 'Regenerative Challenge', st = 'Shows systems work') =>
  `select public.submit_for_assessment('${course}','${st}',array[${ids.map((i) => `'${i}'`).join(',')}]::uuid[]) id`;
check('needs an entry', denied(r = await as('authenticated', A, submit([]))), r);
check('needs a statement', denied(r = await as('authenticated', A, submit([E(1)], 'C', '  '))), r);
check('needs a course', denied(r = await as('authenticated', A, submit([E(1)], ' '))), r);
check("cannot submit another student's entry", denied(r = await as('authenticated', A, submit([E(1), 'bbbbbbbb-0000-0000-0000-000000000001']))), r);
r = await db.query('select count(*)::int n from public.submissions'); check('a refused submission leaves nothing behind', r.rows[0].n === 0, r.rows);
for (const [n, u] of [['guest', GUEST], ['staff', STAFF], ['uninvited', NOBODY]])
  check(`${n} cannot submit`, denied(r = await as('authenticated', u, submit([E(1)]))), r);
check('signed-out visitor cannot submit', denied(r = await as('anon', null, submit([E(1)]))), r);

r = await as('authenticated', A, submit([E(2), E(1), E(2)])); const id = r[0]?.id; check('student submits chosen entries', !!id, r);
r = await as('authenticated', STAFF, `select * from public.submission_entries order by position`);
check('order kept, duplicates dropped', r.map?.((x) => x.title).join() === 'A2,A1', r);
check('skills, methods and AI use come along', r[1]?.skills[0]?.skill_name === 'Eco-Literacy' && r[1]?.methods[0]?.method_name === 'Shown' && r[1]?.ai_use_notes === 'trace1', r);
check('one open submission per course, ignoring case', denied(r = await as('authenticated', A, submit([E(3)], 'regenerative challenge'))), r);
r = await as('authenticated', A, submit([E(3)], 'Another course')); const id2 = r[0]?.id; check('another course is fine', !!id2, r);

await as('authenticated', A, `update public.journal_entries set content='{"v":2}' where id='${E(1)}'`);
await as('authenticated', A, `delete from public.journal_entries where id='${E(2)}'`);
r = await as('authenticated', STAFF, `select * from public.submission_entries where submission_id='${id}' order by position`);
check('later edits do not change the copy', r[1]?.content.v === 1, r);
check('deleting the entry keeps the copy', r[0]?.title === 'A2' && r[0]?.entry_id === null, r);

r = await as('authenticated', STAFF, 'select * from public.journal_entries'); check('staff still cannot read journals', r.length === 0, r);
r = await as('authenticated', STAFF, 'select * from public.list_submissions()'); check('staff list has names and counts', r.length === 2 && r.every((x) => x.student_name === 'a') && r[0].entry_count === 2, r);
for (const [n, u] of [['another student', B], ['guest', GUEST], ['uninvited', NOBODY]]) {
  r = await as('authenticated', u, 'select * from public.submissions'); check(`${n} sees no submissions`, r.length === 0, r);
  r = await as('authenticated', u, 'select * from public.submission_entries'); check(`${n} sees no submitted work`, r.length === 0, r);
  check(`${n} cannot list submissions`, denied(r = await as('authenticated', u, 'select * from public.list_submissions()')), r);
}
check('signed-out visitor reads nothing', denied(r = await as('anon', null, 'select * from public.submission_entries')), r);
check('student cannot write feedback directly', denied(r = await as('authenticated', A, `update public.submissions set feedback='great'`)), r);
check('student cannot respond', denied(r = await as('authenticated', A, `select public.respond_to_submission('${id}','x')`)), r);
check('another student cannot withdraw it', denied(r = await as('authenticated', B, `select public.withdraw_submission('${id}')`)), r);

await as('authenticated', A, `select public.withdraw_submission('${id2}')`);
r = await as('authenticated', STAFF, `select * from public.submissions where id='${id2}'`); check('withdrawn work leaves staff view', r.length === 0, r);
r = await as('authenticated', STAFF, `select * from public.submission_entries where submission_id='${id2}'`); check('withdrawn entries leave staff view', r.length === 0, r);
r = await as('authenticated', A, submit([E(3)], 'Another course')); check('can submit again after withdrawing', !!r[0]?.id, r);

check('feedback is required', denied(r = await as('authenticated', STAFF, `select public.respond_to_submission('${id}',' ')`)), r);
r = await as('authenticated', STAFF, `select public.respond_to_submission('${id}','Strong framing')`); check('staff respond', !denied(r), r);
r = await as('authenticated', A, `select status, feedback from public.submissions where id='${id}'`); check('student reads feedback', r[0]?.status === 'responded' && r[0]?.feedback === 'Strong framing', r);
check('cannot withdraw after a response', denied(r = await as('authenticated', A, `select public.withdraw_submission('${id}')`)), r);
check('cannot respond twice', denied(r = await as('authenticated', STAFF, `select public.respond_to_submission('${id}','again')`)), r);
await db.exec(`insert into public.staff values ('${A}','A too')`);
r = await db.query(`select id from public.submissions where status='submitted' limit 1`);
check('staff cannot respond to their own work', denied(r = await as('authenticated', A, `select public.respond_to_submission('${r.rows[0].id}','me')`)), r);
done();
