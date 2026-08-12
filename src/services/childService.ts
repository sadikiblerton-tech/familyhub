import type { DB } from "./types";
import { ServiceError } from "./types";
import type { Child, Task } from "@/lib/types/database";

export const childService = {
  async listChildren(db: DB, householdId: string): Promise<Child[]> {
    const { data, error } = await db
      .from("children")
      .select("*")
      .eq("household_id", householdId)
      .order("created_at", { ascending: true });
    if (error) throw new ServiceError("Kinder konnten nicht geladen werden.", error);
    return data ?? [];
  },

  async getChild(db: DB, childId: string): Promise<Child> {
    const { data, error } = await db.from("children").select("*").eq("id", childId).single();
    if (error) throw new ServiceError("Kinderprofil konnte nicht geladen werden.", error);
    return data;
  },

  async createChild(db: DB, child: Omit<Child, "id" | "created_at">): Promise<Child> {
    const { data, error } = await db.from("children").insert(child).select().single();
    if (error) throw new ServiceError("Kinderprofil konnte nicht gespeichert werden.", error);
    return data;
  },

  async updateChild(db: DB, childId: string, patch: Partial<Child>): Promise<Child> {
    const { data, error } = await db.from("children").update(patch).eq("id", childId).select().single();
    if (error) throw new ServiceError("Kinderprofil konnte nicht gespeichert werden.", error);
    return data;
  },

  async deleteChild(db: DB, childId: string) {
    const { error } = await db.from("children").delete().eq("id", childId);
    if (error) throw new ServiceError("Kinderprofil konnte nicht gelöscht werden.", error);
  },

  async tasksForChild(db: DB, childId: string): Promise<Task[]> {
    const { data, error } = await db
      .from("tasks")
      .select("*")
      .eq("related_child_id", childId)
      .order("status", { ascending: true })
      .order("due_date", { ascending: true, nullsFirst: false });
    if (error) throw new ServiceError("Aufgaben konnten nicht geladen werden.", error);
    return data ?? [];
  },
};
