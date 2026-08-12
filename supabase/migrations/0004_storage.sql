-- FamilyHub storage buckets & policies
-- Path conventions (enforced via storage.foldername(name)):
--   avatars/{user_id}/{filename}                       (public read, own write)
--   child-avatars/{household_id}/{child_id}/{filename}  (household-scoped, private)
--   task-photos/{household_id}/{task_id}/{filename}     (household-scoped, private)
-- Private buckets are only ever read via signed URLs generated server-side.

insert into storage.buckets (id, name, public)
values
  ('avatars', 'avatars', true),
  ('child-avatars', 'child-avatars', false),
  ('task-photos', 'task-photos', false)
on conflict (id) do nothing;

-- ---------------------------------------------------------------------------
-- avatars: public read (profile pictures shown across the household), only
-- the owning user may write into their own folder.
-- ---------------------------------------------------------------------------

create policy avatars_public_read on storage.objects
  for select to authenticated, anon
  using (bucket_id = 'avatars');

create policy avatars_owner_write on storage.objects
  for insert to authenticated
  with check (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);

create policy avatars_owner_update on storage.objects
  for update to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text)
  with check (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);

create policy avatars_owner_delete on storage.objects
  for delete to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);

-- ---------------------------------------------------------------------------
-- child-avatars: household-scoped, private (signed URLs only)
-- ---------------------------------------------------------------------------

create policy child_avatars_member_read on storage.objects
  for select to authenticated
  using (bucket_id = 'child-avatars' and fh_is_household_member((storage.foldername(name))[1]::uuid));

create policy child_avatars_member_write on storage.objects
  for insert to authenticated
  with check (bucket_id = 'child-avatars' and fh_is_household_member((storage.foldername(name))[1]::uuid));

create policy child_avatars_member_update on storage.objects
  for update to authenticated
  using (bucket_id = 'child-avatars' and fh_is_household_member((storage.foldername(name))[1]::uuid))
  with check (bucket_id = 'child-avatars' and fh_is_household_member((storage.foldername(name))[1]::uuid));

create policy child_avatars_member_delete on storage.objects
  for delete to authenticated
  using (bucket_id = 'child-avatars' and fh_is_household_member((storage.foldername(name))[1]::uuid));

-- ---------------------------------------------------------------------------
-- task-photos: household-scoped, private (signed URLs only)
-- ---------------------------------------------------------------------------

create policy task_photos_member_read on storage.objects
  for select to authenticated
  using (bucket_id = 'task-photos' and fh_is_household_member((storage.foldername(name))[1]::uuid));

create policy task_photos_member_write on storage.objects
  for insert to authenticated
  with check (bucket_id = 'task-photos' and fh_is_household_member((storage.foldername(name))[1]::uuid));

create policy task_photos_member_update on storage.objects
  for update to authenticated
  using (bucket_id = 'task-photos' and fh_is_household_member((storage.foldername(name))[1]::uuid))
  with check (bucket_id = 'task-photos' and fh_is_household_member((storage.foldername(name))[1]::uuid));

create policy task_photos_member_delete on storage.objects
  for delete to authenticated
  using (bucket_id = 'task-photos' and fh_is_household_member((storage.foldername(name))[1]::uuid));
