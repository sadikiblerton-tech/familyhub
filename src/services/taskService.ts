import type { DB } from "./types";
import { ServiceError } from "./types";
import type { AssignmentType, Task, TaskComment, TaskStatus } from "@/lib/types/database";

export type TaskFilter = "mine" | "all" | "shared" | "open" | "done";

export interface ListTasksOptions {
  householdId: string;
  currentUserId: string;
  filter?: TaskFilter;
  areaId?: string;
  personId?: string;
  category?: string;
  search?: string;
}

export interface CreateTaskInput {
  household_id: string;
  title: string;
  description?: string | null;
  area_id?: string | null;
  category?: string | null;
  assigned_user_id?: string | null;
  related_child_id?: string | null;
  assignment_type?: AssignmentType;
  due_date?: string | null;
  priority?: number | null;
  note?: string | null;
  recurring_rule_id?: string | null;
  created_by: string;
}

export const taskService = {
  async listTasks(db: DB, opts: ListTasksOptions): Promise<Task[]> {
    let query = db.from("tasks").select("*").eq("household_id", opts.householdId);

    switch (opts.filter) {
      case "mine":
        query = query.eq("assigned_user_id", opts.currentUserId).neq("status", "done");
        break;
      case "shared":
        query = query.eq("assignment_type", "shared");
        break;
      case "open":
        query = query.eq("status", "open");
        break;
      case "done":
        query = query.eq("status", "done");
        break;
      default:
        break;
    }

    if (opts.areaId) query = query.eq("area_id", opts.areaId);
    if (opts.personId) query = query.eq("assigned_user_id", opts.personId);
    if (opts.category) query = query.eq("category", opts.category);
    if (opts.search) query = query.ilike("title", `%${opts.search}%`);

    const { data, error } = await query.order("due_date", { ascending: true, nullsFirst: false }).order("created_at", { ascending: false });
    if (error) throw new ServiceError("Aufgaben konnten nicht geladen werden.", error);
    return data ?? [];
  },

  async getTask(db: DB, taskId: string): Promise<Task> {
    const { data, error } = await db.from("tasks").select("*").eq("id", taskId).single();
    if (error) throw new ServiceError("Aufgabe konnte nicht geladen werden.", error);
    return data;
  },

  async createTask(db: DB, input: CreateTaskInput): Promise<Task> {
    const { data, error } = await db
      .from("tasks")
      .insert({
        ...input,
        assignment_type: input.assignment_type ?? (input.assigned_user_id ? "person" : "unassigned"),
      })
      .select()
      .single();
    if (error) throw new ServiceError("Aufgabe konnte nicht gespeichert werden.", error);
    return data;
  },

  async updateTask(db: DB, taskId: string, patch: Partial<Task>): Promise<Task> {
    const { data, error } = await db.from("tasks").update(patch).eq("id", taskId).select().single();
    if (error) throw new ServiceError("Aufgabe konnte nicht gespeichert werden.", error);
    return data;
  },

  async deleteTask(db: DB, taskId: string) {
    const { error } = await db.from("tasks").delete().eq("id", taskId);
    if (error) throw new ServiceError("Aufgabe konnte nicht gelöscht werden.", error);
  },

  async completeTask(db: DB, taskId: string, userId: string): Promise<Task> {
    return taskService.updateTask(db, taskId, {
      status: "done" as TaskStatus,
      completed_by: userId,
      completed_at: new Date().toISOString(),
    });
  },

  async skipTask(db: DB, taskId: string, userId: string): Promise<Task> {
    return taskService.updateTask(db, taskId, {
      status: "skipped" as TaskStatus,
      completed_by: userId,
      completed_at: new Date().toISOString(),
    });
  },

  async undoCompletion(db: DB, taskId: string): Promise<Task> {
    const { data, error } = await db.rpc("undo_task_completion", { p_task_id: taskId });
    if (error) throw new ServiceError("Rückgängig machen fehlgeschlagen.", error);
    return data as unknown as Task;
  },

  async takeOver(db: DB, taskId: string, userId: string): Promise<Task> {
    return taskService.updateTask(db, taskId, {
      assigned_user_id: userId,
      assignment_type: "person" as AssignmentType,
    });
  },

  async handOff(db: DB, params: { taskId: string; householdId: string; fromUserId: string; toUserId: string; requiresConfirmation: boolean }) {
    if (!params.requiresConfirmation) {
      return taskService.updateTask(db, params.taskId, {
        assigned_user_id: params.toUserId,
        assignment_type: "person" as AssignmentType,
      });
    }
    const { data, error } = await db
      .from("task_handoffs")
      .insert({
        household_id: params.householdId,
        task_id: params.taskId,
        type: "handoff",
        from_user_id: params.fromUserId,
        to_user_id: params.toUserId,
        requires_confirmation: true,
      })
      .select()
      .single();
    if (error) throw new ServiceError("Weitergabe konnte nicht angefragt werden.", error);
    return data;
  },

  async swapTasks(db: DB, params: { householdId: string; taskId: string; swapWithTaskId: string; fromUserId: string; toUserId: string }) {
    const { data, error } = await db
      .from("task_handoffs")
      .insert({
        household_id: params.householdId,
        task_id: params.taskId,
        swap_with_task_id: params.swapWithTaskId,
        type: "swap",
        from_user_id: params.fromUserId,
        to_user_id: params.toUserId,
        requires_confirmation: true,
      })
      .select()
      .single();
    if (error) throw new ServiceError("Tausch konnte nicht angefragt werden.", error);
    return data;
  },

  async respondToHandoff(db: DB, handoffId: string, accept: boolean) {
    const { error } = await db.rpc("respond_task_handoff", { p_handoff_id: handoffId, p_accept: accept });
    if (error) throw new ServiceError("Anfrage konnte nicht beantwortet werden.", error);
  },

  async pendingHandoffsForUser(db: DB, householdId: string, userId: string) {
    const { data, error } = await db
      .from("task_handoffs")
      .select("*, task:tasks!task_handoffs_task_id_fkey(*)")
      .eq("household_id", householdId)
      .eq("to_user_id", userId)
      .eq("status", "pending");
    if (error) throw new ServiceError("Anfragen konnten nicht geladen werden.", error);
    return data ?? [];
  },

  async listComments(db: DB, taskId: string): Promise<TaskComment[]> {
    const { data, error } = await db
      .from("task_comments")
      .select("*")
      .eq("task_id", taskId)
      .order("created_at", { ascending: true });
    if (error) throw new ServiceError("Kommentare konnten nicht geladen werden.", error);
    return data ?? [];
  },

  async addComment(db: DB, taskId: string, userId: string, content: string): Promise<TaskComment> {
    const { data, error } = await db
      .from("task_comments")
      .insert({ task_id: taskId, user_id: userId, content })
      .select()
      .single();
    if (error) throw new ServiceError("Kommentar konnte nicht gespeichert werden.", error);
    return data;
  },

  async addAttachment(db: DB, taskId: string, storagePath: string, userId: string) {
    const { data, error } = await db
      .from("task_attachments")
      .insert({ task_id: taskId, storage_path: storagePath, type: "photo", created_by: userId })
      .select()
      .single();
    if (error) throw new ServiceError("Foto konnte nicht angehängt werden.", error);
    return data;
  },

  async listAttachments(db: DB, taskId: string) {
    const { data, error } = await db.from("task_attachments").select("*").eq("task_id", taskId);
    if (error) throw new ServiceError("Anhänge konnten nicht geladen werden.", error);
    return data ?? [];
  },
};
