// Tests the method mastery migration against a throwaway in-memory Postgres,
// using a stand-in copy of the tables it depends on. It never touches the live
// database. Run from the repo root:
//   npm i --no-save @electric-sql/pglite@0.2.17
//   node supabase/tests/method-mastery.test.mjs
import { freshDb, applyMigrations, harness } from './helpers.mjs';

const MIGRATIONS = [
  'supabase/migrations/20261106003128_tighten_sharing_access.sql',
  'supabase/migrations/20261221013537_method_mastery.sql',
];
const A = '11111111-1111-1111-1111-111111111111'; // student
const B = '22222222-2222-2222-2222-222222222222'; // another student
const S = '33333333-3333-3333-3333-333333333333'; // staff member
const db = await freshDb();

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

await applyMigrations(db, MIGRATIONS);
await db.exec(`insert into public.staff(auth_user_id,name) values ('${S}','Sam Staff')`);

const id = async (sql) => (await db.query(sql)).rows[0]?.id;
const iceberg = await id("select id from public.methods where title='Iceberg Model'");
const backcast = await id("select id from public.methods where title='Backcasting'");
const aIce = await id("select id from public.journal_entries where title='A-iceberg'");
const aOther = await id("select id from public.journal_entries where title='A-other'");
const bIce = await id("select id from public.journal_entries where title='B-iceberg'");

const { as, check, denied, done } = harness(db);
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

done();
