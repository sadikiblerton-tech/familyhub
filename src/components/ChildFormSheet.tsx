"use client";

import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { childService } from "@/services/childService";
import { useHousehold } from "@/contexts/HouseholdContext";
import { BottomSheet } from "@/components/ui/BottomSheet";
import { Button } from "@/components/ui/Button";
import { Input, Label, Textarea } from "@/components/ui/Input";
import type { Child } from "@/lib/types/database";

export function ChildFormSheet({
  open,
  onClose,
  child,
  onSaved,
}: {
  open: boolean;
  onClose: () => void;
  child?: Child | null;
  onSaved: (child: Child) => void;
}) {
  const { household } = useHousehold();
  const [name, setName] = useState("");
  const [birthDate, setBirthDate] = useState("");
  const [clothingSize, setClothingSize] = useState("");
  const [shoeSize, setShoeSize] = useState("");
  const [schoolOrDaycare, setSchoolOrDaycare] = useState("");
  const [notes, setNotes] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    /* eslint-disable react-hooks/set-state-in-effect --
       Resets the form to the selected child whenever the sheet opens. */
    setName(child?.name ?? "");
    setBirthDate(child?.birth_date ?? "");
    setClothingSize(child?.clothing_size ?? "");
    setShoeSize(child?.shoe_size ?? "");
    setSchoolOrDaycare(child?.school_or_daycare ?? "");
    setNotes(child?.notes ?? "");
    /* eslint-enable react-hooks/set-state-in-effect */
  }, [open, child]);

  async function save() {
    if (!name.trim()) return;
    setSaving(true);
    try {
      const supabase = createClient();
      const patch = {
        name: name.trim(),
        birth_date: birthDate || null,
        clothing_size: clothingSize || null,
        shoe_size: shoeSize || null,
        school_or_daycare: schoolOrDaycare || null,
        notes: notes || null,
      };
      const saved = child
        ? await childService.updateChild(supabase, child.id, patch)
        : await childService.createChild(supabase, {
            household_id: household.id,
            avatar_url: null,
            ...patch,
          });
      onSaved(saved);
      onClose();
    } finally {
      setSaving(false);
    }
  }

  return (
    <BottomSheet open={open} onClose={onClose} title={child ? "Kinderprofil bearbeiten" : "Kind hinzufügen"}>
      <div className="flex flex-col gap-4">
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="childName">Name</Label>
          <Input id="childName" autoFocus value={name} onChange={(e) => setName(e.target.value)} />
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="birth">Geburtsdatum (optional)</Label>
          <Input id="birth" type="date" value={birthDate} onChange={(e) => setBirthDate(e.target.value)} />
        </div>
        <div className="flex gap-3">
          <div className="flex flex-1 flex-col gap-1.5">
            <Label htmlFor="clothing">Kleidergröße (optional)</Label>
            <Input id="clothing" value={clothingSize} onChange={(e) => setClothingSize(e.target.value)} />
          </div>
          <div className="flex flex-1 flex-col gap-1.5">
            <Label htmlFor="shoe">Schuhgröße (optional)</Label>
            <Input id="shoe" value={shoeSize} onChange={(e) => setShoeSize(e.target.value)} />
          </div>
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="school">Kita / Schule (optional)</Label>
          <Input id="school" value={schoolOrDaycare} onChange={(e) => setSchoolOrDaycare(e.target.value)} />
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="notes">Wichtige Notizen (optional)</Label>
          <Textarea id="notes" rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} />
        </div>
        <Button size="lg" disabled={!name.trim() || saving} onClick={save} className="mt-1">
          {saving ? "Wird gespeichert…" : "Speichern"}
        </Button>
      </div>
    </BottomSheet>
  );
}
