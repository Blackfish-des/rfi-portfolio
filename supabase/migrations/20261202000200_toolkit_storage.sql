-- Private storage for Toolkit images and documents, copied from Airtable by
-- the sync so links no longer expire. Signed-in users (students, guests,
-- staff) can read; only the sync, using the service role, writes.
-- Kept separate from the other migrations because it uses Supabase's storage
-- schema, which the in-memory tests don't have.

insert into storage.buckets (id, name, public)
  values ('toolkit', 'toolkit', false)
  on conflict (id) do nothing;

create policy "toolkit: signed-in read" on storage.objects
  for select to authenticated
  using (bucket_id = 'toolkit');
