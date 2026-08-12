"use client";

import { useEffect, useState } from "react";
import { useHousehold } from "@/contexts/HouseholdContext";
import { useRealtimeShopping } from "@/hooks/useRealtimeShopping";
import { useUndoToast } from "@/hooks/useUndoToast";
import { createClient } from "@/lib/supabase/client";
import { shoppingService } from "@/services/shoppingService";
import { inventoryService } from "@/services/inventoryService";
import { activityService } from "@/services/activityService";
import { ShoppingList } from "@/components/ShoppingList";
import { InventoryItem } from "@/components/InventoryItem";
import { AddShoppingItemSheet } from "@/components/AddShoppingItemSheet";
import { EmptyState } from "@/components/EmptyState";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { COMMON_INVENTORY_ITEMS } from "@/lib/templates";
import { cn } from "@/lib/utils";
import type { HouseholdInventoryItem, ShoppingItem as ShoppingItemType } from "@/lib/types/database";

type Tab = "list" | "inventory";

export default function ShoppingPage() {
  const { household, profile } = useHousehold();
  const { items, setItems } = useRealtimeShopping(household.id);
  const { toast, showUndo } = useUndoToast();

  const [tab, setTab] = useState<Tab>("list");
  const [addOpen, setAddOpen] = useState(false);
  const [inventory, setInventory] = useState<HouseholdInventoryItem[]>([]);
  const [newInventoryName, setNewInventoryName] = useState("");

  useEffect(() => {
    const supabase = createClient();
    inventoryService.listInventory(supabase, household.id).then(setInventory);
  }, [household.id]);

  const open = items.filter((i) => i.status === "open");
  const purchased = items
    .filter((i) => i.status === "purchased")
    .sort((a, b) => (b.purchased_at! > a.purchased_at! ? 1 : -1))
    .slice(0, 10);

  async function togglePurchased(item: ShoppingItemType) {
    const supabase = createClient();
    if (item.status === "open") {
      const updated = await shoppingService.markPurchased(supabase, item.id, profile.id);
      setItems((prev) => prev.map((i) => (i.id === item.id ? updated : i)));
      await activityService.log(supabase, {
        household_id: household.id,
        user_id: profile.id,
        action: "shopping_item_purchased",
        entity_type: "shopping_item",
        entity_id: item.id,
        metadata: { name: item.name },
      });
      showUndo(`"${item.name}" gekauft`, async () => {
        const reverted = await shoppingService.undoPurchase(supabase, item.id);
        setItems((prev) => prev.map((i) => (i.id === item.id ? reverted : i)));
      });
    } else {
      const updated = await shoppingService.undoPurchase(supabase, item.id);
      setItems((prev) => prev.map((i) => (i.id === item.id ? updated : i)));
    }
  }

  async function addInventoryItem(nameOverride?: string) {
    const name = (nameOverride ?? newInventoryName).trim();
    if (!name) return;
    const supabase = createClient();
    const created = await inventoryService.addInventoryItem(supabase, { household_id: household.id, name });
    setInventory((prev) => [...prev, created]);
    setNewInventoryName("");
  }

  async function markLow(item: HouseholdInventoryItem) {
    const supabase = createClient();
    const updated = await inventoryService.markLow(supabase, item.id);
    setInventory((prev) => prev.map((i) => (i.id === item.id ? updated : i)));
    // The shopping list realtime subscription picks up the auto-added item;
    // no local merge needed here.
  }

  async function markEnough(item: HouseholdInventoryItem) {
    const supabase = createClient();
    const updated = await inventoryService.markEnough(supabase, item.id, profile.id);
    setInventory((prev) => prev.map((i) => (i.id === item.id ? updated : i)));
  }

  const availableCommonItems = COMMON_INVENTORY_ITEMS.filter(
    (name) => !inventory.some((i) => i.name.toLowerCase() === name.toLowerCase())
  );

  return (
    <div className="pt-1">
      <div className="mb-5 flex gap-2">
        <button
          onClick={() => setTab("list")}
          className={cn(
            "rounded-full px-4 py-2 text-sm font-medium",
            tab === "list" ? "bg-accent text-accent-foreground" : "bg-surface-muted text-muted"
          )}
        >
          Einkaufsliste
        </button>
        <button
          onClick={() => setTab("inventory")}
          className={cn(
            "rounded-full px-4 py-2 text-sm font-medium",
            tab === "inventory" ? "bg-accent text-accent-foreground" : "bg-surface-muted text-muted"
          )}
        >
          Vorräte
        </button>
      </div>

      {tab === "list" ? (
        <>
          <Button onClick={() => setAddOpen(true)} className="mb-5">
            Artikel hinzufügen
          </Button>

          {open.length === 0 ? (
            <EmptyState title="Alles besorgt" description="Die Einkaufsliste ist leer." />
          ) : (
            <ShoppingList items={open} onTogglePurchased={togglePurchased} />
          )}

          {purchased.length > 0 && (
            <div className="mt-8">
              <h3 className="mb-2 text-sm font-semibold text-muted">Gekauft</h3>
              <ShoppingList items={purchased} onTogglePurchased={togglePurchased} />
            </div>
          )}
        </>
      ) : (
        <>
          <p className="mb-4 text-sm text-muted">
            Markiere Artikel als &quot;wird knapp&quot; – sie landen automatisch auf der Einkaufsliste.
          </p>

          <div className="mb-5 flex gap-2">
            <Input
              value={newInventoryName}
              onChange={(e) => setNewInventoryName(e.target.value)}
              placeholder="Neuer Vorrat"
              onKeyDown={(e) => e.key === "Enter" && addInventoryItem()}
            />
            <Button onClick={() => addInventoryItem()} disabled={!newInventoryName.trim()}>
              Hinzufügen
            </Button>
          </div>

          {availableCommonItems.length > 0 && (
            <div className="mb-5 flex flex-wrap gap-2">
              {availableCommonItems.map((name) => (
                <button
                  key={name}
                  onClick={() => addInventoryItem(name)}
                  className="rounded-full border border-border px-3.5 py-2 text-sm"
                >
                  + {name}
                </button>
              ))}
            </div>
          )}

          {inventory.length === 0 ? (
            <EmptyState title="Keine Vorräte erfasst" description="Füge Artikel hinzu, die euch oft ausgehen." />
          ) : (
            <div className="flex flex-col gap-2">
              {inventory.map((item) => (
                <InventoryItem key={item.id} item={item} onMarkLow={markLow} onMarkEnough={markEnough} />
              ))}
            </div>
          )}
        </>
      )}

      <AddShoppingItemSheet
        open={addOpen}
        onClose={() => setAddOpen(false)}
        onCreated={(item) => setItems((prev) => [item, ...prev])}
      />

      {toast}
    </div>
  );
}
