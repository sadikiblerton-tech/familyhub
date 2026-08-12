import type { DB } from "./types";
import { ServiceError } from "./types";
import type { HouseholdInventoryItem } from "@/lib/types/database";

export const inventoryService = {
  async listInventory(db: DB, householdId: string): Promise<HouseholdInventoryItem[]> {
    const { data, error } = await db
      .from("household_inventory")
      .select("*")
      .eq("household_id", householdId)
      .order("name", { ascending: true });
    if (error) throw new ServiceError("Vorräte konnten nicht geladen werden.", error);
    return data ?? [];
  },

  async addInventoryItem(db: DB, item: { household_id: string; name: string; default_shopping_category?: string }): Promise<HouseholdInventoryItem> {
    const { data, error } = await db
      .from("household_inventory")
      .insert({ ...item, default_shopping_category: item.default_shopping_category ?? "Haushalt" })
      .select()
      .single();
    if (error) throw new ServiceError("Vorrat konnte nicht hinzugefügt werden.", error);
    return data;
  },

  async markLow(db: DB, inventoryId: string): Promise<HouseholdInventoryItem> {
    const { data, error } = await db.rpc("mark_inventory_low", { p_inventory_id: inventoryId });
    if (error) throw new ServiceError("Konnte nicht als knapp markiert werden.", error);
    return data as unknown as HouseholdInventoryItem;
  },

  async markEnough(db: DB, inventoryId: string, userId: string): Promise<HouseholdInventoryItem> {
    const { data, error } = await db
      .from("household_inventory")
      .update({ status: "enough", last_updated_by: userId, updated_at: new Date().toISOString() })
      .eq("id", inventoryId)
      .select()
      .single();
    if (error) throw new ServiceError("Status konnte nicht gespeichert werden.", error);
    return data;
  },

  async deleteItem(db: DB, inventoryId: string) {
    const { error } = await db.from("household_inventory").delete().eq("id", inventoryId);
    if (error) throw new ServiceError("Eintrag konnte nicht gelöscht werden.", error);
  },
};
