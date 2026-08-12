-- FamilyHub functions & triggers
-- Membership helpers, household creation/invite RPCs, recurring-task generation.

-- ---------------------------------------------------------------------------
-- Membership helpers (security definer to avoid RLS recursion)
-- ---------------------------------------------------------------------------

create or replace function fh_is_household_member(p_household_id uuid)
returns boolean
language sql
security definer
set search_path = public
stable
as $$
  select exists (
    select 1 from household_members
    where household_id = p_household_id and user_id = auth.uid()
  );
$$;

create or replace function fh_is_household_admin(p_household_id uuid)
returns boolean
language sql
security definer
set search_path = public
stable
as $$
  select exists (
    select 1 from household_members
    where household_id = p_household_id and user_id = auth.uid() and role = 'admin'
  );
$$;

-- ---------------------------------------------------------------------------
-- updated_at maintenance
-- ---------------------------------------------------------------------------

create or replace function fh_set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create trigger trg_tasks_updated_at
  before update on tasks
  for each row execute function fh_set_updated_at();

-- ---------------------------------------------------------------------------
-- profile bootstrap: create a profiles row whenever a new auth user signs up
-- ---------------------------------------------------------------------------

create or replace function fh_handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into profiles (id, email, first_name, last_name, avatar_url)
  values (
    new.id,
    new.email,
    coalesce(new.raw_user_meta_data ->> 'first_name', split_part(coalesce(new.email, 'Neu'), '@', 1)),
    new.raw_user_meta_data ->> 'last_name',
    new.raw_user_meta_data ->> 'avatar_url'
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

create trigger trg_on_auth_user_created
  after insert on auth.users
  for each row execute function fh_handle_new_user();

-- ---------------------------------------------------------------------------
-- create_household RPC: creates household + adds caller as admin member
-- ---------------------------------------------------------------------------

create or replace function create_household(p_name text)
returns households
language plpgsql
security definer
set search_path = public
as $$
declare
  v_household households;
begin
  if auth.uid() is null then
    raise exception 'not authenticated';
  end if;
  if char_length(trim(coalesce(p_name, ''))) = 0 then
    raise exception 'household name required';
  end if;

  insert into households (name, created_by)
  values (trim(p_name), auth.uid())
  returning * into v_household;

  insert into household_members (household_id, user_id, role)
  values (v_household.id, auth.uid(), 'admin');

  insert into activity_log (household_id, user_id, action, entity_type, entity_id)
  values (v_household.id, auth.uid(), 'household_created', 'household', v_household.id);

  return v_household;
end;
$$;

-- ---------------------------------------------------------------------------
-- Invite creation: only admins may mint invites
-- ---------------------------------------------------------------------------

create or replace function create_household_invite(p_household_id uuid)
returns household_invites
language plpgsql
security definer
set search_path = public
as $$
declare
  v_invite household_invites;
begin
  if not fh_is_household_admin(p_household_id) then
    raise exception 'only admins can create invites';
  end if;

  insert into household_invites (household_id, invited_by)
  values (p_household_id, auth.uid())
  returning * into v_invite;

  return v_invite;
end;
$$;

-- ---------------------------------------------------------------------------
-- Public-safe invite lookup (no auth required to preview) + join RPC
-- ---------------------------------------------------------------------------

create or replace function get_invite_info(p_token text)
returns table (household_name text, valid boolean)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_invite household_invites;
begin
  select * into v_invite from household_invites where token = p_token;

  if not found or v_invite.used_at is not null or v_invite.expires_at < now() then
    return query select null::text, false;
    return;
  end if;

  return query
    select h.name, true from households h where h.id = v_invite.household_id;
end;
$$;

create or replace function join_household_via_invite(p_token text)
returns households
language plpgsql
security definer
set search_path = public
as $$
declare
  v_invite household_invites;
  v_household households;
begin
  if auth.uid() is null then
    raise exception 'not authenticated';
  end if;

  select * into v_invite from household_invites where token = p_token for update;

  if not found then
    raise exception 'invite not found';
  end if;
  if v_invite.used_at is not null then
    raise exception 'invite already used';
  end if;
  if v_invite.expires_at < now() then
    raise exception 'invite expired';
  end if;

  select * into v_household from households where id = v_invite.household_id;

  insert into household_members (household_id, user_id, role)
  values (v_invite.household_id, auth.uid(), 'member')
  on conflict (household_id, user_id) do nothing;

  update household_invites
    set used_at = now(), used_by = auth.uid()
    where id = v_invite.id;

  insert into activity_log (household_id, user_id, action, entity_type, entity_id)
  values (v_invite.household_id, auth.uid(), 'member_joined', 'household_member', auth.uid());

  return v_household;
end;
$$;

-- ---------------------------------------------------------------------------
-- Remove member: admin, or self (leave household)
-- ---------------------------------------------------------------------------

create or replace function remove_household_member(p_household_id uuid, p_user_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not (fh_is_household_admin(p_household_id) or p_user_id = auth.uid()) then
    raise exception 'not permitted';
  end if;

  delete from household_members
    where household_id = p_household_id and user_id = p_user_id;

  insert into activity_log (household_id, user_id, action, entity_type, entity_id)
  values (p_household_id, auth.uid(), 'member_removed', 'household_member', p_user_id);
end;
$$;

-- ---------------------------------------------------------------------------
-- Recurring task scheduling
-- ---------------------------------------------------------------------------

create or replace function fh_compute_next_due(
  p_frequency_type recurrence_frequency,
  p_interval int,
  p_day_of_week int,
  p_day_of_month int,
  p_repeat_after_completion boolean,
  p_from timestamptz
)
returns timestamptz
language plpgsql
immutable
as $$
declare
  v_next timestamptz;
begin
  if p_repeat_after_completion then
    return p_from + make_interval(days => greatest(coalesce(p_interval, 1), 1));
  end if;

  case p_frequency_type
    when 'daily' then
      v_next := p_from + interval '1 day';
    when 'every_x_days' then
      v_next := p_from + make_interval(days => greatest(coalesce(p_interval, 1), 1));
    when 'weekly' then
      if p_day_of_week is not null then
        v_next := p_from + interval '1 day';
        while extract(dow from v_next)::int <> p_day_of_week loop
          v_next := v_next + interval '1 day';
        end loop;
      else
        v_next := p_from + interval '7 days';
      end if;
    when 'every_x_weeks' then
      v_next := p_from + make_interval(weeks => greatest(coalesce(p_interval, 1), 1));
    when 'monthly' then
      if p_day_of_month is not null then
        v_next := (date_trunc('month', p_from) + interval '1 month')
          + make_interval(days => least(p_day_of_month, 28) - 1);
      else
        v_next := p_from + interval '1 month';
      end if;
    when 'every_x_months' then
      v_next := p_from + make_interval(months => greatest(coalesce(p_interval, 1), 1));
    when 'yearly' then
      v_next := p_from + interval '1 year';
    else
      v_next := p_from + interval '7 days';
  end case;

  return v_next;
end;
$$;

-- On completion of a recurring task, generate the next open instance.
-- Rotation is derived from who completed the current instance (spec #17),
-- so no separate rotation cursor needs to stay in sync.
create or replace function fh_handle_task_completion()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_rule recurring_rules;
  v_next_due timestamptz;
  v_next_assignee uuid;
  v_next_assignment_type assignment_type;
  v_rotation_len int;
  v_current_idx int;
begin
  if new.status in ('done', 'skipped')
     and old.status is distinct from new.status
     and old.status = 'open'
     and new.recurring_rule_id is not null then
    select * into v_rule from recurring_rules where id = new.recurring_rule_id and active = true;

    if found then
      v_next_due := fh_compute_next_due(
        v_rule.frequency_type,
        v_rule.interval,
        v_rule.day_of_week,
        v_rule.day_of_month,
        v_rule.repeat_after_completion,
        coalesce(new.completed_at, now())
      );

      v_next_assignee := new.assigned_user_id;
      v_next_assignment_type := new.assignment_type;

      if v_rule.rotation_enabled and array_length(v_rule.rotation_members, 1) > 0 then
        v_rotation_len := array_length(v_rule.rotation_members, 1);
        v_current_idx := array_position(v_rule.rotation_members, coalesce(new.completed_by, new.assigned_user_id));

        if v_current_idx is null then
          v_next_assignee := v_rule.rotation_members[1];
        else
          v_next_assignee := v_rule.rotation_members[(v_current_idx % v_rotation_len) + 1];
        end if;
        v_next_assignment_type := 'person';
      end if;

      -- Guard against duplicates; the partial unique index also enforces this.
      if not exists (
        select 1 from tasks where recurring_rule_id = new.recurring_rule_id and status = 'open'
      ) then
        insert into tasks (
          household_id, title, description, area_id, category,
          assigned_user_id, related_child_id, assignment_type,
          status, due_date, recurring_rule_id, priority, note, created_by
        ) values (
          new.household_id, new.title, new.description, new.area_id, new.category,
          v_next_assignee, new.related_child_id, v_next_assignment_type,
          'open', v_next_due, new.recurring_rule_id, new.priority, new.note,
          coalesce(new.completed_by, new.created_by)
        );
      end if;
    end if;
  end if;

  return new;
end;
$$;

create trigger trg_task_completion
  after update on tasks
  for each row execute function fh_handle_task_completion();

-- ---------------------------------------------------------------------------
-- Inventory -> shopping list ("wird knapp", spec #25)
-- ---------------------------------------------------------------------------

create or replace function mark_inventory_low(p_inventory_id uuid)
returns household_inventory
language plpgsql
security definer
set search_path = public
as $$
declare
  v_item household_inventory;
  v_existing_open_id uuid;
begin
  select * into v_item from household_inventory where id = p_inventory_id;
  if not found then
    raise exception 'inventory item not found';
  end if;
  if not fh_is_household_member(v_item.household_id) then
    raise exception 'not permitted';
  end if;

  update household_inventory
    set status = 'low', last_updated_by = auth.uid(), updated_at = now()
    where id = p_inventory_id
    returning * into v_item;

  select id into v_existing_open_id
    from shopping_items
    where household_id = v_item.household_id
      and status = 'open'
      and lower(name) = lower(v_item.name)
    limit 1;

  if v_existing_open_id is null then
    insert into shopping_items (household_id, name, category, created_by)
    values (v_item.household_id, v_item.name, v_item.default_shopping_category, auth.uid());
  end if;

  return v_item;
end;
$$;

-- When an inventory item is repurchased, flip it back to "enough".
create or replace function fh_restock_inventory_on_purchase()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.status = 'purchased' and old.status is distinct from 'purchased' then
    update household_inventory
      set status = 'enough', last_updated_by = new.purchased_by, updated_at = now()
      where household_id = new.household_id and lower(name) = lower(new.name);
  end if;
  return new;
end;
$$;

create trigger trg_shopping_item_purchased
  after update on shopping_items
  for each row execute function fh_restock_inventory_on_purchase();

-- ---------------------------------------------------------------------------
-- Task handoff / swap confirmation (spec #12/#13)
-- ---------------------------------------------------------------------------

create or replace function respond_task_handoff(p_handoff_id uuid, p_accept boolean)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_handoff task_handoffs;
begin
  select * into v_handoff from task_handoffs where id = p_handoff_id for update;
  if not found then
    raise exception 'handoff not found';
  end if;
  if v_handoff.to_user_id <> auth.uid() then
    raise exception 'not permitted';
  end if;
  if v_handoff.status <> 'pending' then
    raise exception 'handoff already resolved';
  end if;

  if p_accept then
    update tasks set assigned_user_id = v_handoff.to_user_id, assignment_type = 'person'
      where id = v_handoff.task_id;

    if v_handoff.type = 'swap' and v_handoff.swap_with_task_id is not null then
      update tasks set assigned_user_id = v_handoff.from_user_id, assignment_type = 'person'
        where id = v_handoff.swap_with_task_id;
    end if;

    update task_handoffs set status = 'accepted', resolved_at = now() where id = p_handoff_id;
  else
    update task_handoffs set status = 'declined', resolved_at = now() where id = p_handoff_id;
  end if;
end;
$$;

-- ---------------------------------------------------------------------------
-- Undo a completion/skip within the grace window (spec #47). Atomically
-- removes the auto-generated next instance (if any) and reopens the task,
-- so the partial unique index on open recurring tasks is never violated.
-- ---------------------------------------------------------------------------

create or replace function undo_task_completion(p_task_id uuid)
returns tasks
language plpgsql
security definer
set search_path = public
as $$
declare
  v_task tasks;
begin
  select * into v_task from tasks where id = p_task_id for update;
  if not found then
    raise exception 'task not found';
  end if;
  if not fh_is_household_member(v_task.household_id) then
    raise exception 'not permitted';
  end if;
  if v_task.status not in ('done', 'skipped') then
    raise exception 'task is not completed';
  end if;

  if v_task.recurring_rule_id is not null then
    delete from tasks
      where recurring_rule_id = v_task.recurring_rule_id
        and status = 'open'
        and id <> v_task.id;
  end if;

  update tasks
    set status = 'open', completed_by = null, completed_at = null
    where id = p_task_id
    returning * into v_task;

  return v_task;
end;
$$;
