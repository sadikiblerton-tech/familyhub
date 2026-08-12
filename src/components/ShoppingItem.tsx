"use client";

import { Check } from "lucide-react";
import { cn } from "@/lib/utils";
import type { ShoppingItem as ShoppingItemType } from "@/lib/types/database";

export function ShoppingItem({
  item,
  onTogglePurchased,
}: {
  item: ShoppingItemType;
  onTogglePurchased: (item: ShoppingItemType) => void;
}) {
  const purchased = item.status === "purchased";

  return (
    <button
      onClick={() => onTogglePurchased(item)}
      className={cn(
        "flex w-full items-center gap-3 rounded-2xl border border-border bg-surface px-4 py-3.5 text-left transition-opacity",
        purchased && "opacity-60"
      )}
    >
      <span
        className={cn(
          "flex h-7 w-7 shrink-0 items-center justify-center rounded-full border-2",
          purchased ? "border-positive bg-positive-bg text-positive" : "border-border"
        )}
      >
        {purchased && <Check size={16} strokeWidth={3} />}
      </span>
      <span className="flex-1">
        <span className={cn("block text-sm font-medium", purchased && "line-through")}>{item.name}</span>
        <span className="block text-xs text-muted">
          {item.category}
          {item.quantity ? ` · ${item.quantity}` : ""}
        </span>
      </span>
    </button>
  );
}
