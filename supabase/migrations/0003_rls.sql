-- FamilyHub row level security
-- Every household-scoped table is readable/writable only by members of that
-- household (fh_is_household_member), with admin-only writes where noted.

alter table profiles enable row level security;
alter table households enable row level security;
alter table household_members enable row level security;
alter table household_invites enable row level security;
alter table children enable row level security;
alter table areas enable row level security;
alter table recurring_rules enable row level security;
alter table tasks enable row level security;
alter table task_handoffs enable row level security;
alter table task_attachments enable row level security;
alter table task_comments enable row level security;
alter table shopping_items enable row level security;
alter table household_inventory enable row level security;
alter table activity_log enable row level security;
alter table notification_preferences enable row level security;

-- ---------------------------------------------------------------------------
-- profiles: names/avatars are visible to any signed-in user (needed to
-- render co-members, task creators, etc across households); writes are
-- restricted to the owner.
-- ---------------------------------------------------------------------------

create policy profiles_select_authenticated on profiles
  for select to authenticated
  using (true);

create policy profiles_insert_self on profiles
  for insert to authenticated
  with check (id = auth.uid());

create policy profiles_update_self on profiles
  for update to authenticated
  using (id = auth.uid())
  with check (id = auth.uid());

-- ---------------------------------------------------------------------------
-- households
-- ---------------------------------------------------------------------------

create policy households_select_member on households
  for select to authenticated
  using (fh_is_household_member(id));

-- Row creation happens through create_household() (security definer); no
-- direct insert policy is granted so clients can't bypass member bootstrap.

create policy households_update_admin on households
  for update to authenticated
  using (fh_is_household_admin(id))
  with check (fh_is_household_admin(id));

create policy households_delete_admin on households
  for delete to authenticated
  using (fh_is_household_admin(id));

-- ---------------------------------------------------------------------------
-- household_members
-- ---------------------------------------------------------------------------

create policy household_members_select_member on household_members
  for select to authenticated
  using (fh_is_household_member(household_id));

-- Inserts happen via create_household() / join_household_via_invite().
-- Deletes go through remove_household_member(); no direct policies needed
-- for insert/delete, keeping membership changes auditable and validated.

-- ---------------------------------------------------------------------------
-- household_invites: admins manage invites; token lookup for joining goes
-- through get_invite_info()/join_household_via_invite() (security definer),
-- so unauthenticated users never query this table directly.
-- ---------------------------------------------------------------------------

create policy household_invites_select_admin on household_invites
  for select to authenticated
  using (fh_is_household_admin(household_id));

create policy household_invites_delete_admin on household_invites
  for delete to authenticated
  using (fh_is_household_admin(household_id));

-- ---------------------------------------------------------------------------
-- children
-- ---------------------------------------------------------------------------

create policy children_select_member on children
  for select to authenticated
  using (fh_is_household_member(household_id));

create policy children_insert_member on children
  for insert to authenticated
  with check (fh_is_household_member(household_id));

create policy children_update_member on children
  for update to authenticated
  using (fh_is_household_member(household_id))
  with check (fh_is_household_member(household_id));

create policy children_delete_member on children
  for delete to authenticated
  using (fh_is_household_member(household_id));

-- ---------------------------------------------------------------------------
-- areas
-- ---------------------------------------------------------------------------

create policy areas_select_member on areas
  for select to authenticated
  using (fh_is_household_member(household_id));

create policy areas_insert_member on areas
  for insert to authenticated
  with check (fh_is_household_member(household_id));

create policy areas_update_member on areas
  for update to authenticated
  using (fh_is_household_member(household_id))
  with check (fh_is_household_member(household_id));

create policy areas_delete_member on areas
  for delete to authenticated
  using (fh_is_household_member(household_id));

-- ---------------------------------------------------------------------------
-- recurring_rules
-- ---------------------------------------------------------------------------

create policy recurring_rules_select_member on recurring_rules
  for select to authenticated
  using (fh_is_household_member(household_id));

create policy recurring_rules_insert_member on recurring_rules
  for insert to authenticated
  with check (fh_is_household_member(household_id));

create policy recurring_rules_update_member on recurring_rules
  for update to authenticated
  using (fh_is_household_member(household_id))
  with check (fh_is_household_member(household_id));

create policy recurring_rules_delete_member on recurring_rules
  for delete to authenticated
  using (fh_is_household_member(household_id));

-- ---------------------------------------------------------------------------
-- tasks
-- ---------------------------------------------------------------------------

create policy tasks_select_member on tasks
  for select to authenticated
  using (fh_is_household_member(household_id));

create policy tasks_insert_member on tasks
  for insert to authenticated
  with check (fh_is_household_member(household_id) and created_by = auth.uid());

create policy tasks_update_member on tasks
  for update to authenticated
  using (fh_is_household_member(household_id))
  with check (fh_is_household_member(household_id));

create policy tasks_delete_creator_or_admin on tasks
  for delete to authenticated
  using (fh_is_household_member(household_id) and (created_by = auth.uid() or fh_is_household_admin(household_id)));

-- ---------------------------------------------------------------------------
-- task_handoffs
-- ---------------------------------------------------------------------------

create policy task_handoffs_select_member on task_handoffs
  for select to authenticated
  using (fh_is_household_member(household_id));

create policy task_handoffs_insert_member on task_handoffs
  for insert to authenticated
  with check (fh_is_household_member(household_id) and from_user_id = auth.uid());

create policy task_handoffs_update_participant on task_handoffs
  for update to authenticated
  using (from_user_id = auth.uid() or to_user_id = auth.uid())
  with check (from_user_id = auth.uid() or to_user_id = auth.uid());

-- ---------------------------------------------------------------------------
-- task_attachments / task_comments (scoped via parent task's household)
-- ---------------------------------------------------------------------------

create policy task_attachments_select_member on task_attachments
  for select to authenticated
  using (exists (
    select 1 from tasks t where t.id = task_id and fh_is_household_member(t.household_id)
  ));

create policy task_attachments_insert_member on task_attachments
  for insert to authenticated
  with check (
    created_by = auth.uid()
    and exists (select 1 from tasks t where t.id = task_id and fh_is_household_member(t.household_id))
  );

create policy task_attachments_delete_creator on task_attachments
  for delete to authenticated
  using (created_by = auth.uid());

create policy task_comments_select_member on task_comments
  for select to authenticated
  using (exists (
    select 1 from tasks t where t.id = task_id and fh_is_household_member(t.household_id)
  ));

create policy task_comments_insert_member on task_comments
  for insert to authenticated
  with check (
    user_id = auth.uid()
    and exists (select 1 from tasks t where t.id = task_id and fh_is_household_member(t.household_id))
  );

create policy task_comments_delete_own on task_comments
  for delete to authenticated
  using (user_id = auth.uid());

-- ---------------------------------------------------------------------------
-- shopping_items
-- ---------------------------------------------------------------------------

create policy shopping_items_select_member on shopping_items
  for select to authenticated
  using (fh_is_household_member(household_id));

create policy shopping_items_insert_member on shopping_items
  for insert to authenticated
  with check (fh_is_household_member(household_id) and created_by = auth.uid());

create policy shopping_items_update_member on shopping_items
  for update to authenticated
  using (fh_is_household_member(household_id))
  with check (fh_is_household_member(household_id));

create policy shopping_items_delete_member on shopping_items
  for delete to authenticated
  using (fh_is_household_member(household_id));

-- ---------------------------------------------------------------------------
-- household_inventory
-- ---------------------------------------------------------------------------

create policy household_inventory_select_member on household_inventory
  for select to authenticated
  using (fh_is_household_member(household_id));

create policy household_inventory_insert_member on household_inventory
  for insert to authenticated
  with check (fh_is_household_member(household_id));

create policy household_inventory_update_member on household_inventory
  for update to authenticated
  using (fh_is_household_member(household_id))
  with check (fh_is_household_member(household_id));

create policy household_inventory_delete_member on household_inventory
  for delete to authenticated
  using (fh_is_household_member(household_id));

-- ---------------------------------------------------------------------------
-- activity_log: append-only from members' point of view
-- ---------------------------------------------------------------------------

create policy activity_log_select_member on activity_log
  for select to authenticated
  using (fh_is_household_member(household_id));

create policy activity_log_insert_member on activity_log
  for insert to authenticated
  with check (fh_is_household_member(household_id) and user_id = auth.uid());

-- ---------------------------------------------------------------------------
-- notification_preferences: strictly own row
-- ---------------------------------------------------------------------------

create policy notification_preferences_select_self on notification_preferences
  for select to authenticated
  using (user_id = auth.uid());

create policy notification_preferences_upsert_self on notification_preferences
  for insert to authenticated
  with check (user_id = auth.uid());

create policy notification_preferences_update_self on notification_preferences
  for update to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());
