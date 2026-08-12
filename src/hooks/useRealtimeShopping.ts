"use client";

import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { shoppingService } from "@/services/shoppingService";
import type { ShoppingItem } from "@/lib/types/database";

export function useRealtimeShopping(householdId: string) {
  const [items, setItems] = useState<ShoppingItem[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const supabase = createClient();
    let cancelled = false;

    shoppingService.listItems(supabase, householdId).then((data) => {
      if (!cancelled) {
        setItems(data);
        setLoading(false);
      }
    });

    const channel = supabase
      .channel(`shopping-${householdId}`)
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "shopping_items", filter: `household_id=eq.${householdId}` },
        (payload) => {
          setItems((prev) => {
            if (payload.eventType === "INSERT") {
              const row = payload.new as ShoppingItem;
              return prev.some((i) => i.id === row.id) ? prev : [row, ...prev];
            }
            if (payload.eventType === "UPDATE") {
              const row = payload.new as ShoppingItem;
              return prev.map((i) => (i.id === row.id ? row : i));
            }
            if (payload.eventType === "DELETE") {
              const row = payload.old as ShoppingItem;
              return prev.filter((i) => i.id !== row.id);
            }
            return prev;
          });
        }
      )
      .subscribe();

    return () => {
      cancelled = true;
      supabase.removeChannel(channel);
    };
  }, [householdId]);

  return { items, setItems, loading };
}
