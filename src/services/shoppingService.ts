import type { DB } from "./types";
import { ServiceError } from "./types";
import type { ShoppingItem } from "@/lib/types/database";

export const shoppingService = {
  async listItems(db: DB, householdId: string, status?: "open" | "purchased"): Promise<ShoppingItem[]> {
    let query = db.from("shopping_items").select("*").eq("household_id", householdId);
    if (status) query = query.eq("status", status);
    const { data, error } = await query.order("created_at", { ascending: false });
    if (error) throw new ServiceError("Einkaufsliste konnte nicht geladen werden.", error);
    return data ?? [];
  },

  async addItem(db: DB, item: { household_id: string; name: string; category?: string; quantity?: string | null; note?: string | null; created_by: string }): Promise<ShoppingItem> {
    const { data, error } = await db
      .from("shopping_items")
      .insert({ ...item, category: item.category ?? "Sonstiges" })
      .select()
      .single();
    if (error) throw new ServiceError("Artikel konnte nicht hinzugefügt werden.", error);
    return data;
  },

  async markPurchased(db: DB, itemId: string, userId: string): Promise<ShoppingItem> {
    const { data, error } = await db
      .from("shopping_items")
      .update({ status: "purchased", purchased_by: userId, purchased_at: new Date().toISOString() })
      .eq("id", itemId)
      .select()
      .single();
    if (error) throw new ServiceError("Artikel konnte nicht markiert werden.", error);
    return data;
  },

  async undoPurchase(db: DB, itemId: string): Promise<ShoppingItem> {
    const { data, error } = await db
      .from("shopping_items")
      .update({ status: "open", purchased_by: null, purchased_at: null })
      .eq("id", itemId)
      .select()
      .single();
    if (error) throw new ServiceError("Rückgängig machen fehlgeschlagen.", error);
    return data;
  },

  async deleteItem(db: DB, itemId: string) {
    const { error } = await db.from("shopping_items").delete().eq("id", itemId);
    if (error) throw new ServiceError("Artikel konnte nicht gelöscht werden.", error);
  },

  async frequentlyBought(db: DB, householdId: string, limit = 8): Promise<string[]> {
    const { data, error } = await db
      .from("shopping_items")
      .select("name")
      .eq("household_id", householdId)
      .order("created_at", { ascending: false })
      .limit(200);
    if (error) throw new ServiceError("Vorschläge konnten nicht geladen werden.", error);

    const counts = new Map<string, number>();
    for (const row of data ?? []) {
      const key = row.name.trim();
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
    return [...counts.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, limit)
      .map(([name]) => name);
  },
};
