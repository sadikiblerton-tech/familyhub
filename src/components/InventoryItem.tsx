"use client";

import { cn } from "@/lib/utils";
import type { HouseholdInventoryItem } from "@/lib/types/database";

export function InventoryItem({
  item,
  onMarkLow,
  onMarkEnough,
}: {
  item: HouseholdInventoryItem;
  onMarkLow: (item: HouseholdInventoryItem) => void;
  onMarkEnough: (item: HouseholdInventoryItem) => void;
}) {
  const low = item.status === "low";

  return (
    <div className="flex items-center justify-between rounded-2xl border border-border bg-surface px-4 py-3.5">
      <span className="text-sm font-medium">{item.name}</span>
      <button
        onClick={() => (low ? onMarkEnough(item) : onMarkLow(item))}
        className={cn(
          "rounded-full px-3.5 py-1.5 text-xs font-medium",
          low ? "bg-accent/15 text-accent" : "bg-surface-muted text-muted"
        )}
      >
        {low ? "Wird knapp" : "Genug"}
      </button>
    </div>
  );
}
