# RFI Portfolio

## Toolkit progress and method levels

Students track their mastery of each Regenerative Futures Toolkit method on four levels:
Encountered, Practised, Adapted and Led. They set Encountered and Practised themselves.
For Adapted and Led they send a request with the journal entries that show it, and a
staff member confirms it or explains what is missing. Staff see those entries only while
the request is open.

## Putting work forward for assessment

At `/assessment` a student picks journal entries for one course and says what they show.
Staff read a copy at `/staff/assessment` and send feedback. Students can withdraw until then.

## Toolkit library and guests

Access is by invitation only; nobody signs themselves up. Staff invite RFI students
and guests at `/staff/people`. Students get a portfolio and the library. Guests get the
library only and never see student work. An account created without an invitation
has no access. Existing students keep theirs.

The library lives inside the portfolio. Students, staff and guests sign in once and
browse the Regenerative Futures Toolkit at `/library`. Unreviewed methods are shown.

While Airtable and the portfolio run side by side, Airtable is the master copy of
method content. `POST /api/sync-methods` mirrors it here (read only, nothing is sent
to Airtable), copies images and documents into private storage so links don't expire,
and hides methods deleted in Airtable.

Setup:

- Apply the migrations in `supabase/migrations` in order. The library migration checks
  that the sign-up trigger is called `on_auth_user_created` and stops if it isn't.
- Server settings: `SUPABASE_SERVICE_ROLE_KEY` (sync and guest invitations; never send
  it to the browser), `SYNC_SECRET`, `AIRTABLE_PAT`, `AIRTABLE_BASE_ID`,
  `AIRTABLE_METHODS_TABLE_ID`, optionally `AIRTABLE_CATEGORIES_TABLE_ID` (defaults to
  "Categories"), and `NEXT_PUBLIC_BASE_URL`.
- In Supabase Auth, turn off "Allow new users to sign up". Invitations still work.
- In Supabase Auth, set the "Invite user" email template link to
  `{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=invite&next=/auth/reset-password`
- Add staff in the Supabase SQL editor:
  `insert into public.staff (auth_user_id, name) values ('<auth user id>', '<name>');`

Database tests run against an in-memory Postgres and never touch the live database:

```bash
npm i --no-save @electric-sql/pglite@0.2.17
node supabase/tests/access-rules.test.mjs supabase/migrations/20261106003128_tighten_sharing_access.sql
node supabase/tests/method-mastery.test.mjs
node supabase/tests/library-access.test.mjs
node supabase/tests/assessment-submissions.test.mjs
```

This is a [Next.js](https://nextjs.org) project bootstrapped with [`create-next-app`](https://nextjs.org/docs/app/api-reference/cli/create-next-app).

## Getting Started

First, run the development server:

```bash
npm run dev
# or
yarn dev
# or
pnpm dev
# or
bun dev
```

Open [http://localhost:3000](http://localhost:3000) with your browser to see the result.

You can start editing the page by modifying `app/page.tsx`. The page auto-updates as you edit the file.

This project uses [`next/font`](https://nextjs.org/docs/app/building-your-application/optimizing/fonts) to automatically optimize and load [Geist](https://vercel.com/font), a new font family for Vercel.

## Learn More

To learn more about Next.js, take a look at the following resources:

- [Next.js Documentation](https://nextjs.org/docs) - learn about Next.js features and API.
- [Learn Next.js](https://nextjs.org/learn) - an interactive Next.js tutorial.

You can check out [the Next.js GitHub repository](https://github.com/vercel/next.js) - your feedback and contributions are welcome!

## Deploy on Vercel

The easiest way to deploy your Next.js app is to use the [Vercel Platform](https://vercel.com/new?utm_medium=default-template&filter=next.js&utm_source=create-next-app&utm_campaign=create-next-app-readme) from the creators of Next.js.

Check out our [Next.js deployment documentation](https://nextjs.org/docs/app/building-your-application/deploying) for more details.
