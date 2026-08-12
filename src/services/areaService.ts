import type { DB } from "./types";
import { ServiceError } from "./types";
import type { Area } from "@/lib/types/database";

export const areaService = {
  async listAreas(db: DB, householdId: string): Promise<Area[]> {
    const { data, error } = await db
      .from("areas")
      .select("*")
      .eq("household_id", householdId)
      .order("sort_order", { ascending: true });
    if (error) throw new ServiceError("Bereiche konnten nicht geladen werden.", error);
    return data ?? [];
  },

  async getArea(db: DB, areaId: string): Promise<Area> {
    const { data, error } = await db.from("areas").select("*").eq("id", areaId).single();
    if (error) throw new ServiceError("Bereich konnte nicht geladen werden.", error);
    return data;
  },

  async createArea(db: DB, area: { household_id: string; name: string; icon?: string; sort_order?: number }): Promise<Area> {
    const { data, error } = await db
      .from("areas")
      .insert({ ...area, icon: area.icon ?? "home", sort_order: area.sort_order ?? 0 })
      .select()
      .single();
    if (error) throw new ServiceError("Bereich konnte nicht gespeichert werden.", error);
    return data;
  },

  async createAreas(db: DB, areas: { household_id: string; name: string; icon?: string; sort_order: number }[]): Promise<Area[]> {
    const { data, error } = await db.from("areas").insert(areas).select();
    if (error) throw new ServiceError("Bereiche konnten nicht gespeichert werden.", error);
    return data ?? [];
  },

  async renameArea(db: DB, areaId: string, name: string) {
    const { data, error } = await db.from("areas").update({ name }).eq("id", areaId).select().single();
    if (error) throw new ServiceError("Bereich konnte nicht gespeichert werden.", error);
    return data;
  },

  async reorderAreas(db: DB, updates: { id: string; sort_order: number }[]) {
    await Promise.all(
      updates.map((u) => db.from("areas").update({ sort_order: u.sort_order }).eq("id", u.id))
    );
  },

  async deleteArea(db: DB, areaId: string) {
    const { error } = await db.from("areas").delete().eq("id", areaId);
    if (error) throw new ServiceError("Bereich konnte nicht gelöscht werden.", error);
  },
};
