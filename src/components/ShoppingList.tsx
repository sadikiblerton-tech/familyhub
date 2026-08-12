import { ShoppingItem } from "@/components/ShoppingItem";
import type { ShoppingItem as ShoppingItemType } from "@/lib/types/database";

export function ShoppingList({
  items,
  onTogglePurchased,
}: {
  items: ShoppingItemType[];
  onTogglePurchased: (item: ShoppingItemType) => void;
}) {
  const grouped = items.reduce<Record<string, ShoppingItemType[]>>((acc, item) => {
    (acc[item.category] ??= []).push(item);
    return acc;
  }, {});

  return (
    <div className="flex flex-col gap-6">
      {Object.entries(grouped).map(([category, categoryItems]) => (
        <div key={category}>
          <h3 className="mb-2 text-sm font-semibold text-muted">{category}</h3>
          <div className="flex flex-col gap-2">
            {categoryItems.map((item) => (
              <ShoppingItem key={item.id} item={item} onTogglePurchased={onTogglePurchased} />
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}
