// Hand-written mirror of supabase/migrations/*.sql.
// Regenerate/reconcile with `supabase gen types typescript` once the project
// is linked; keep in sync manually until then.

export type HouseholdRole = "admin" | "member";
export type AssignmentType = "person" | "shared" | "unassigned";
export type TaskStatus = "open" | "done" | "skipped";
export type RecurrenceFrequency =
  | "daily"
  | "every_x_days"
  | "weekly"
  | "every_x_weeks"
  | "monthly"
  | "every_x_months"
  | "yearly";
export type ShoppingStatus = "open" | "purchased";
export type InventoryStatus = "enough" | "low";
export type AttachmentType = "photo" | "file";
export type HandoffType = "handoff" | "swap";
export type HandoffStatus = "pending" | "accepted" | "declined" | "cancelled";

export interface Profile {
  id: string;
  email: string;
  first_name: string;
  last_name: string | null;
  avatar_url: string | null;
  created_at: string;
}

export interface Household {
  id: string;
  name: string;
  created_by: string;
  created_at: string;
}

export interface HouseholdMember {
  id: string;
  household_id: string;
  user_id: string;
  role: HouseholdRole;
  joined_at: string;
}

export interface HouseholdInvite {
  id: string;
  household_id: string;
  token: string;
  invited_by: string;
  expires_at: string;
  used_at: string | null;
  used_by: string | null;
  created_at: string;
}

export interface Child {
  id: string;
  household_id: string;
  name: string;
  avatar_url: string | null;
  birth_date: string | null;
  clothing_size: string | null;
  shoe_size: string | null;
  school_or_daycare: string | null;
  notes: string | null;
  created_at: string;
}

export interface Area {
  id: string;
  household_id: string;
  name: string;
  icon: string;
  sort_order: number;
  created_at: string;
}

export interface RecurringRule {
  id: string;
  household_id: string;
  frequency_type: RecurrenceFrequency;
  interval: number;
  day_of_week: number | null;
  day_of_month: number | null;
  repeat_after_completion: boolean;
  rotation_enabled: boolean;
  rotation_members: string[];
  active: boolean;
  created_at: string;
}

export interface Task {
  id: string;
  household_id: string;
  title: string;
  description: string | null;
  area_id: string | null;
  category: string | null;
  assigned_user_id: string | null;
  related_child_id: string | null;
  assignment_type: AssignmentType;
  status: TaskStatus;
  due_date: string | null;
  recurring_rule_id: string | null;
  priority: number | null;
  note: string | null;
  created_by: string;
  completed_by: string | null;
  completed_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface TaskHandoff {
  id: string;
  household_id: string;
  task_id: string;
  swap_with_task_id: string | null;
  type: HandoffType;
  from_user_id: string;
  to_user_id: string;
  status: HandoffStatus;
  requires_confirmation: boolean;
  created_at: string;
  resolved_at: string | null;
}

export interface TaskAttachment {
  id: string;
  task_id: string;
  storage_path: string;
  type: AttachmentType;
  created_by: string;
  created_at: string;
}

export interface TaskComment {
  id: string;
  task_id: string;
  user_id: string;
  content: string;
  created_at: string;
}

export interface ShoppingItem {
  id: string;
  household_id: string;
  name: string;
  category: string;
  quantity: string | null;
  note: string | null;
  image_url: string | null;
  status: ShoppingStatus;
  created_by: string;
  purchased_by: string | null;
  purchased_at: string | null;
  created_at: string;
}

export interface HouseholdInventoryItem {
  id: string;
  household_id: string;
  name: string;
  status: InventoryStatus;
  default_shopping_category: string;
  last_updated_by: string | null;
  updated_at: string;
}

export interface ActivityLogEntry {
  id: string;
  household_id: string;
  user_id: string;
  action: string;
  entity_type: string;
  entity_id: string | null;
  metadata: Record<string, unknown>;
  created_at: string;
}

export interface NotificationPreferences {
  user_id: string;
  task_assigned: boolean;
  task_handed_off: boolean;
  task_due: boolean;
  member_joined: boolean;
  push_subscription: Record<string, unknown> | null;
  updated_at: string;
}

export interface Database {
  public: {
    Tables: {
      profiles: { Row: Profile; Insert: Partial<Profile> & { id: string; email: string; first_name: string }; Update: Partial<Profile> };
      households: { Row: Household; Insert: Partial<Household>; Update: Partial<Household> };
      household_members: { Row: HouseholdMember; Insert: Partial<HouseholdMember>; Update: Partial<HouseholdMember> };
      household_invites: { Row: HouseholdInvite; Insert: Partial<HouseholdInvite>; Update: Partial<HouseholdInvite> };
      children: { Row: Child; Insert: Partial<Child>; Update: Partial<Child> };
      areas: { Row: Area; Insert: Partial<Area>; Update: Partial<Area> };
      recurring_rules: { Row: RecurringRule; Insert: Partial<RecurringRule>; Update: Partial<RecurringRule> };
      tasks: { Row: Task; Insert: Partial<Task>; Update: Partial<Task> };
      task_handoffs: { Row: TaskHandoff; Insert: Partial<TaskHandoff>; Update: Partial<TaskHandoff> };
      task_attachments: { Row: TaskAttachment; Insert: Partial<TaskAttachment>; Update: Partial<TaskAttachment> };
      task_comments: { Row: TaskComment; Insert: Partial<TaskComment>; Update: Partial<TaskComment> };
      shopping_items: { Row: ShoppingItem; Insert: Partial<ShoppingItem>; Update: Partial<ShoppingItem> };
      household_inventory: { Row: HouseholdInventoryItem; Insert: Partial<HouseholdInventoryItem>; Update: Partial<HouseholdInventoryItem> };
      activity_log: { Row: ActivityLogEntry; Insert: Partial<ActivityLogEntry>; Update: Partial<ActivityLogEntry> };
      notification_preferences: { Row: NotificationPreferences; Insert: Partial<NotificationPreferences>; Update: Partial<NotificationPreferences> };
    };
  };
}
