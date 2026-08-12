"use client";

import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { shoppingService } from "@/services/shoppingService";
import { activityService } from "@/services/activityService";
import { useHousehold } from "@/contexts/HouseholdContext";
import { SHOPPING_CATEGORIES } from "@/lib/templates";
import { BottomSheet } from "@/components/ui/BottomSheet";
import { Button } from "@/components/ui/Button";
import { Input, Label } from "@/components/ui/Input";
import { cn } from "@/lib/utils";
import type { ShoppingItem } from "@/lib/types/database";

export function AddShoppingItemSheet({
  open,
  onClose,
  onCreated,
}: {
  open: boolean;
  onClose: () => void;
  onCreated?: (item: ShoppingItem) => void;
}) {
  const { household, profile } = useHousehold();
  const [name, setName] = useState("");
  const [category, setCategory] = useState(SHOPPING_CATEGORIES[0]);
  const [quantity, setQuantity] = useState("");
  const [note, setNote] = useState("");
  const [suggestions, setSuggestions] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    const supabase = createClient();
    shoppingService.frequentlyBought(supabase, household.id).then(setSuggestions);
  }, [open, household.id]);

  function reset() {
    setName("");
    setCategory(SHOPPING_CATEGORIES[0]);
    setQuantity("");
    setNote("");
    setError(null);
  }

  async function submit(nameOverride?: string) {
    const value = (nameOverride ?? name).trim();
    if (!value) return;
    setSaving(true);
    setError(null);
    try {
      const supabase = createClient();
      const item = await shoppingService.addItem(supabase, {
        household_id: household.id,
        name: value,
        category,
        quantity: quantity || null,
        note: note || null,
        created_by: profile.id,
      });
      await activityService.log(supabase, {
        household_id: household.id,
        user_id: profile.id,
        action: "shopping_item_added",
        entity_type: "shopping_item",
        entity_id: item.id,
        metadata: { name: item.name },
      });
      onCreated?.(item);
      reset();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Artikel konnte nicht gespeichert werden.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <BottomSheet
      open={open}
      onClose={() => {
        reset();
        onClose();
      }}
      title="Zur Einkaufsliste"
    >
      <div className="flex flex-col gap-4">
        {suggestions.length > 0 && (
          <div className="flex flex-col gap-1.5">
            <Label>Schnell hinzufügen</Label>
            <div className="flex flex-wrap gap-2">
              {suggestions.map((s) => (
                <button
                  key={s}
                  type="button"
                  disabled={saving}
                  onClick={() => submit(s)}
                  className="rounded-full border border-border px-3.5 py-2 text-sm"
                >
                  {s}
                </button>
              ))}
            </div>
          </div>
        )}

        <div className="flex flex-col gap-1.5">
          <Label htmlFor="itemName">Artikel</Label>
          <Input
            id="itemName"
            autoFocus
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="z. B. Milch"
          />
        </div>

        <div className="flex flex-col gap-1.5">
          <Label>Kategorie</Label>
          <div className="flex flex-wrap gap-2">
            {SHOPPING_CATEGORIES.map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => setCategory(c)}
                className={cn(
                  "rounded-full border px-3.5 py-2 text-sm",
                  category === c ? "border-accent bg-accent/10 text-accent" : "border-border"
                )}
              >
                {c}
              </button>
            ))}
          </div>
        </div>

        <div className="flex gap-3">
          <div className="flex flex-1 flex-col gap-1.5">
            <Label htmlFor="quantity">Menge (optional)</Label>
            <Input id="quantity" value={quantity} onChange={(e) => setQuantity(e.target.value)} />
          </div>
          <div className="flex flex-1 flex-col gap-1.5">
            <Label htmlFor="note">Notiz (optional)</Label>
            <Input id="note" value={note} onChange={(e) => setNote(e.target.value)} />
          </div>
        </div>

        {error && <p className="text-sm text-danger">{error}</p>}

        <Button size="lg" disabled={!name.trim() || saving} onClick={() => submit()} className="mt-1">
          {saving ? "Wird gespeichert…" : "Hinzufügen"}
        </Button>
      </div>
    </BottomSheet>
  );
}
