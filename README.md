# RFI Portfolio

## Toolkit progress and method levels

Students track their mastery of each Regenerative Futures Toolkit method on four levels:
Encountered, Practised, Adapted and Led. They set Encountered and Practised themselves.
For Adapted and Led they send a request with the journal entries that show it, and a
staff member confirms it or explains what is missing. Staff see those entries only while
the request is open.

Setup:

- Apply the migrations in `supabase/migrations` in order.
- Set `SUPABASE_SERVICE_ROLE_KEY` on the server. The Toolkit sync (`POST /api/sync-methods`
  with the `x-sync-secret` header) needs it, because signed-out callers have no table access.
  Keep this key out of anything sent to the browser.
- Add staff in the Supabase SQL editor:
  `insert into public.staff (auth_user_id, name) values ('<auth user id>', '<name>');`

Database tests run against an in-memory Postgres and never touch the live database:

```bash
npm i --no-save @electric-sql/pglite@0.2.17
node supabase/tests/access-rules.test.mjs supabase/migrations/20261106003128_tighten_sharing_access.sql
node supabase/tests/method-mastery.test.mjs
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
