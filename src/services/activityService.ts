import type { DB } from "./types";
import { ServiceError } from "./types";
import type { ActivityLogEntry } from "@/lib/types/database";

export const activityService = {
  async log(db: DB, entry: { household_id: string; user_id: string; action: string; entity_type: string; entity_id?: string | null; metadata?: Record<string, unknown> }) {
    const { error } = await db.from("activity_log").insert({
      household_id: entry.household_id,
      user_id: entry.user_id,
      action: entry.action,
      entity_type: entry.entity_type,
      entity_id: entry.entity_id ?? null,
      metadata: entry.metadata ?? {},
    });
    if (error) throw new ServiceError("Aktivität konnte nicht gespeichert werden.", error);
  },

  async listForHousehold(db: DB, householdId: string, limit = 30): Promise<ActivityLogEntry[]> {
    const { data, error } = await db
      .from("activity_log")
      .select("*")
      .eq("household_id", householdId)
      .order("created_at", { ascending: false })
      .limit(limit);
    if (error) throw new ServiceError("Verlauf konnte nicht geladen werden.", error);
    return data ?? [];
  },

  async listForEntity(db: DB, entityType: string, entityId: string): Promise<ActivityLogEntry[]> {
    const { data, error } = await db
      .from("activity_log")
      .select("*")
      .eq("entity_type", entityType)
      .eq("entity_id", entityId)
      .order("created_at", { ascending: false });
    if (error) throw new ServiceError("Verlauf konnte nicht geladen werden.", error);
    return data ?? [];
  },
};

export const ACTIVITY_LABELS: Record<string, (meta: Record<string, unknown>) => string> = {
  task_created: () => "hat eine Aufgabe erstellt",
  task_completed: () => "hat eine Aufgabe erledigt",
  task_taken_over: () => "hat eine Aufgabe übernommen",
  task_handed_off: () => "hat eine Aufgabe weitergegeben",
  household_created: () => "hat den Haushalt erstellt",
  member_joined: () => "ist dem Haushalt beigetreten",
  member_removed: () => "wurde aus dem Haushalt entfernt",
  shopping_item_added: (m) => `hat "${m.name ?? ""}" zur Einkaufsliste hinzugefügt`,
  shopping_item_purchased: (m) => `hat "${m.name ?? ""}" gekauft`,
};
