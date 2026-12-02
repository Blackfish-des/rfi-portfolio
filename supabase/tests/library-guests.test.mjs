// Tests the Toolkit library and guest migration against a throwaway in-memory
// Postgres. It never touches the live database. Run from the repo root:
//   npm i --no-save @electric-sql/pglite@0.2.17
//   node supabase/tests/library-guests.test.mjs
import { freshDb, applyMigrations, harness } from './helpers.mjs';

const STUDENT = '11111111-1111-1111-1111-111111111111';
const STAFF = '33333333-3333-3333-3333-333333333333';
const GUEST = '44444444-4444-4444-4444-444444444444';
const LATE = '55555555-5555-5555-5555-555555555555';

const db = await freshDb();
await db.exec(`
insert into auth.users values ('${STUDENT}','stu@x.org'),('${STAFF}','sam@x.org');
insert into public.methods(airtable_id,title,category) values ('rec1','Iceberg Model','Systems Thinking'),('rec2','Old Method','Systems Thinking');
insert into public.journal_entries(portfolio_id,title) select p.id,'Student entry' from public.portfolios p join public.students s on s.id=p.student_id where s.auth_user_id='${STUDENT}';
`);
await applyMigrations(db, [
  'supabase/migrations/20261106003128_tighten_sharing_access.sql',
  'supabase/migrations/20261202000000_method_mastery.sql',
  'supabase/migrations/20261202000100_toolkit_library.sql',
]);
// The live database may have an older rule letting signed-in users read every
// method. The README says to drop it; this test checks the result once it is.
await db.exec(`drop policy "Signed-in users read methods" on public.methods;`);
await db.exec(`
delete from public.portfolios where student_id in (select id from public.students where auth_user_id='${STAFF}');
delete from public.students where auth_user_id='${STAFF}';
insert into public.staff values ('${STAFF}','Sam Staff',now());
update public.methods set published=false where title='Old Method';
insert into public.method_categories(airtable_id,name,description) values ('cat1','Systems Thinking','Seeing wholes');
`);

const { as, check, denied, done } = harness(db);

// Library reads.
const stuMethods = await as('authenticated', STUDENT, 'select title from public.methods order by title');
check('student reads published methods only', !denied(stuMethods) && stuMethods.length === 1 && stuMethods[0].title === 'Iceberg Model', stuMethods);
const staffMethods = await as('authenticated', STAFF, 'select title from public.methods');
check('staff also see unpublished methods', staffMethods.length === 2, staffMethods);
check('signed-out visitor cannot read methods', denied(await as('anon', '', 'select * from public.methods')));
check('signed-out visitor cannot read categories', denied(await as('anon', '', 'select * from public.method_categories')));
check('student reads categories', (await as('authenticated', STUDENT, 'select name from public.method_categories')).length === 1);
check('nobody signed in can edit categories', denied(await as('authenticated', STAFF, `update public.method_categories set description='x'`)));
check('nobody signed in can edit methods', denied(await as('authenticated', STAFF, `update public.methods set title='x'`)));
check('nobody signed in can add methods', denied(await as('authenticated', STUDENT, `insert into public.methods(title,category) values ('x','y')`)));

// Invitations.
check('student cannot invite a guest', denied(await as('authenticated', STUDENT, `select public.invite_guest('g@x.org','Gail')`)));
check('invalid email refused', denied(await as('authenticated', STAFF, `select public.invite_guest('not-an-email','Gail')`)));
check('existing account cannot be invited', denied(await as('authenticated', STAFF, `select public.invite_guest('STU@x.org','Stu')`)));
check('staff invite a guest', !denied(await as('authenticated', STAFF, `select public.invite_guest('  Gail@X.org ','Gail Guest')`)));
check('student cannot see invitations', (await as('authenticated', STUDENT, 'select * from public.guest_invites')).length === 0);
check('staff see the invitation, email tidied', (await as('authenticated', STAFF, 'select email from public.guest_invites'))[0]?.email === 'gail@x.org');
check('no direct insert into guests', denied(await as('authenticated', STUDENT, `insert into public.guests values ('${STUDENT}','me','stu@x.org',null,now())`)));

// Accepting: the account is created when the invite is sent.
await db.exec(`insert into auth.users values ('${GUEST}','gail@x.org')`);
check('invited person becomes a guest', (await db.query(`select count(*)::int n from public.guests where auth_user_id='${GUEST}'`)).rows[0].n === 1);
check('invited person gets no student record or portfolio', (await db.query(`select count(*)::int n from public.students where auth_user_id='${GUEST}'`)).rows[0].n === 0 && (await db.query('select count(*)::int n from public.portfolios')).rows[0].n === 1);
check('invitation marked accepted', (await db.query(`select accepted_at from public.guest_invites where email='gail@x.org'`)).rows[0].accepted_at !== null);
check('ordinary sign-up still makes a student', await (async () => {
  await db.exec(`insert into auth.users values ('66666666-6666-6666-6666-666666666666','new@x.org')`);
  return (await db.query(`select count(*)::int n from public.students where email='new@x.org'`)).rows[0].n === 1;
})());

// Guest access.
check('guest knows they are a guest', (await as('authenticated', GUEST, 'select public.is_guest() g'))[0].g === true);
check('student is not a guest', (await as('authenticated', STUDENT, 'select public.is_guest() g'))[0].g === false);
check('guest reads published methods', (await as('authenticated', GUEST, 'select title from public.methods')).length === 1);
check('guest reads no journal entries', (await as('authenticated', GUEST, 'select count(*)::int n from public.journal_entries'))[0].n === 0);
check('guest reads no student records', (await as('authenticated', GUEST, 'select count(*)::int n from public.students'))[0].n === 0);
check('guest reads no portfolios', (await as('authenticated', GUEST, 'select count(*)::int n from public.portfolios'))[0].n === 0);
check('guest reads no method levels', (await as('authenticated', GUEST, 'select count(*)::int n from public.method_levels'))[0].n === 0);
check('guest cannot set a method level', denied(await as('authenticated', GUEST, `select public.set_method_level((select id from public.methods where title='Iceberg Model'),1::smallint)`)));
check('guest cannot invite others', denied(await as('authenticated', GUEST, `select public.invite_guest('h@x.org','Hal')`)));
check('guest sees only their own guest row', (await as('authenticated', GUEST, 'select count(*)::int n from public.guests'))[0].n === 1);
check('student sees no guest rows', (await as('authenticated', STUDENT, 'select count(*)::int n from public.guests'))[0].n === 0);

// Expired invitations don't make guests.
await as('authenticated', STAFF, `select public.invite_guest('late@x.org','Late')`);
await db.exec(`update public.guest_invites set expires_at=now()-interval '1 day' where email='late@x.org'`);
await db.exec(`insert into auth.users values ('${LATE}','late@x.org')`);
check('expired invitation does not make a guest', (await db.query(`select count(*)::int n from public.guests where auth_user_id='${LATE}'`)).rows[0].n === 0);

check('signed-out visitor cannot call invite_guest', denied(await as('anon', '', `select public.invite_guest('z@x.org','Z')`)));
check('trigger function not callable directly', denied(await as('authenticated', STAFF, 'select public.handle_invited_guest()')));

done();
