-- FamilyHub core schema
-- Phase 1: tables, enums, indexes. No RLS yet (see 0004_rls_policies.sql).

create extension if not exists "pgcrypto";

-- ---------------------------------------------------------------------------
-- Enums
-- ---------------------------------------------------------------------------

create type household_role as enum ('admin', 'member');

create type assignment_type as enum ('person', 'shared', 'unassigned');

create type task_status as enum ('open', 'done', 'skipped');

create type recurrence_frequency as enum (
  'daily',
  'every_x_days',
  'weekly',
  'every_x_weeks',
  'monthly',
  'every_x_months',
  'yearly'
);

create type shopping_status as enum ('open', 'purchased');

create type inventory_status as enum ('enough', 'low');

create type attachment_type as enum ('photo', 'file');

-- ---------------------------------------------------------------------------
-- profiles (1:1 with auth.users)
-- ---------------------------------------------------------------------------

create table profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  email text not null,
  first_name text not null,
  last_name text,
  avatar_url text,
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- households
-- ---------------------------------------------------------------------------

create table households (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(trim(name)) > 0),
  created_by uuid not null references profiles (id) on delete restrict,
  created_at timestamptz not null default now()
);

create table household_members (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references households (id) on delete cascade,
  user_id uuid not null references profiles (id) on delete cascade,
  role household_role not null default 'member',
  joined_at timestamptz not null default now(),
  unique (household_id, user_id)
);

create index household_members_household_idx on household_members (household_id);
create index household_members_user_idx on household_members (user_id);

create table household_invites (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references households (id) on delete cascade,
  token text not null unique default encode(gen_random_bytes(24), 'base64url'),
  invited_by uuid not null references profiles (id) on delete cascade,
  expires_at timestamptz not null default (now() + interval '14 days'),
  used_at timestamptz,
  used_by uuid references profiles (id),
  created_at timestamptz not null default now()
);

create index household_invites_household_idx on household_invites (household_id);

-- ---------------------------------------------------------------------------
-- children
-- ---------------------------------------------------------------------------

create table children (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references households (id) on delete cascade,
  name text not null check (char_length(trim(name)) > 0),
  avatar_url text,
  birth_date date,
  clothing_size text,
  shoe_size text,
  school_or_daycare text,
  notes text,
  created_at timestamptz not null default now()
);

create index children_household_idx on children (household_id);

-- ---------------------------------------------------------------------------
-- areas (rooms)
-- ---------------------------------------------------------------------------

create table areas (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references households (id) on delete cascade,
  name text not null check (char_length(trim(name)) > 0),
  icon text not null default 'home',
  sort_order int not null default 0,
  created_at timestamptz not null default now()
);

create index areas_household_idx on areas (household_id);

-- ---------------------------------------------------------------------------
-- recurring_rules
-- ---------------------------------------------------------------------------

create table recurring_rules (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references households (id) on delete cascade,
  frequency_type recurrence_frequency not null default 'weekly',
  interval int not null default 1 check (interval > 0),
  day_of_week int check (day_of_week between 0 and 6),
  day_of_month int check (day_of_month between 1 and 31),
  repeat_after_completion boolean not null default false,
  rotation_enabled boolean not null default false,
  rotation_members uuid[] not null default '{}',
  active boolean not null default true,
  created_at timestamptz not null default now()
);

create index recurring_rules_household_idx on recurring_rules (household_id);

-- ---------------------------------------------------------------------------
-- tasks
-- ---------------------------------------------------------------------------

create table tasks (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references households (id) on delete cascade,
  title text not null check (char_length(trim(title)) > 0),
  description text,
  area_id uuid references areas (id) on delete set null,
  category text,
  assigned_user_id uuid references profiles (id) on delete set null,
  related_child_id uuid references children (id) on delete set null,
  assignment_type assignment_type not null default 'unassigned',
  status task_status not null default 'open',
  due_date timestamptz,
  recurring_rule_id uuid references recurring_rules (id) on delete set null,
  priority smallint check (priority between 1 and 3),
  note text,
  created_by uuid not null references profiles (id) on delete restrict,
  completed_by uuid references profiles (id),
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint assigned_user_requires_person_type check (
    (assignment_type = 'person' and assigned_user_id is not null)
    or (assignment_type != 'person')
  )
);

create index tasks_household_idx on tasks (household_id);
create index tasks_assigned_user_idx on tasks (assigned_user_id);
create index tasks_status_idx on tasks (household_id, status);
create index tasks_area_idx on tasks (area_id);
create index tasks_recurring_rule_idx on tasks (recurring_rule_id);
create index tasks_related_child_idx on tasks (related_child_id);

-- Only one open instance of a recurring rule may exist at a time (spec #14).
create unique index tasks_recurring_open_unique
  on tasks (recurring_rule_id)
  where (status = 'open' and recurring_rule_id is not null);

-- Pending transfer/handoff requests (spec #12/#13), confirmable by recipient.
create type handoff_type as enum ('handoff', 'swap');
create type handoff_status as enum ('pending', 'accepted', 'declined', 'cancelled');

create table task_handoffs (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references households (id) on delete cascade,
  task_id uuid not null references tasks (id) on delete cascade,
  swap_with_task_id uuid references tasks (id) on delete cascade,
  type handoff_type not null default 'handoff',
  from_user_id uuid not null references profiles (id),
  to_user_id uuid not null references profiles (id),
  status handoff_status not null default 'pending',
  requires_confirmation boolean not null default true,
  created_at timestamptz not null default now(),
  resolved_at timestamptz
);

create index task_handoffs_task_idx on task_handoffs (task_id);
create index task_handoffs_to_user_idx on task_handoffs (to_user_id);

-- ---------------------------------------------------------------------------
-- task attachments & comments
-- ---------------------------------------------------------------------------

create table task_attachments (
  id uuid primary key default gen_random_uuid(),
  task_id uuid not null references tasks (id) on delete cascade,
  storage_path text not null,
  type attachment_type not null default 'photo',
  created_by uuid not null references profiles (id),
  created_at timestamptz not null default now()
);

create index task_attachments_task_idx on task_attachments (task_id);

create table task_comments (
  id uuid primary key default gen_random_uuid(),
  task_id uuid not null references tasks (id) on delete cascade,
  user_id uuid not null references profiles (id),
  content text not null check (char_length(trim(content)) > 0),
  created_at timestamptz not null default now()
);

create index task_comments_task_idx on task_comments (task_id);

-- ---------------------------------------------------------------------------
-- shopping
-- ---------------------------------------------------------------------------

create table shopping_items (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references households (id) on delete cascade,
  name text not null check (char_length(trim(name)) > 0),
  category text not null default 'Sonstiges',
  quantity text,
  note text,
  image_url text,
  status shopping_status not null default 'open',
  created_by uuid not null references profiles (id),
  purchased_by uuid references profiles (id),
  purchased_at timestamptz,
  created_at timestamptz not null default now()
);

create index shopping_items_household_idx on shopping_items (household_id, status);

create table household_inventory (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references households (id) on delete cascade,
  name text not null check (char_length(trim(name)) > 0),
  status inventory_status not null default 'enough',
  default_shopping_category text not null default 'Haushalt',
  last_updated_by uuid references profiles (id),
  updated_at timestamptz not null default now(),
  unique (household_id, name)
);

create index household_inventory_household_idx on household_inventory (household_id);

-- ---------------------------------------------------------------------------
-- activity log
-- ---------------------------------------------------------------------------

create table activity_log (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references households (id) on delete cascade,
  user_id uuid not null references profiles (id),
  action text not null,
  entity_type text not null,
  entity_id uuid,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index activity_log_household_idx on activity_log (household_id, created_at desc);

-- ---------------------------------------------------------------------------
-- notification preferences (spec #41 - user-configurable)
-- ---------------------------------------------------------------------------

create table notification_preferences (
  user_id uuid primary key references profiles (id) on delete cascade,
  task_assigned boolean not null default true,
  task_handed_off boolean not null default true,
  task_due boolean not null default true,
  member_joined boolean not null default true,
  push_subscription jsonb,
  updated_at timestamptz not null default now()
);
