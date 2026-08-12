"use client";

import { useState } from "react";
import { ListChecks, ShoppingCart, Baby } from "lucide-react";
import { BottomSheet } from "@/components/ui/BottomSheet";
import { TaskCreateSheet } from "@/components/TaskCreateSheet";
import { AddShoppingItemSheet } from "@/components/AddShoppingItemSheet";
import { useHousehold } from "@/contexts/HouseholdContext";
import { createClient } from "@/lib/supabase/client";
import { childService } from "@/services/childService";
import type { Child } from "@/lib/types/database";

type Option = "task" | "shopping" | "child-task";

export function QuickCreateSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { household } = useHousehold();
  const [active, setActive] = useState<Option | null>(null);
  const [children, setChildren] = useState<Child[] | null>(null);
  const [childPickerFor, setChildPickerFor] = useState<string | undefined>(undefined);

  async function chooseChildTask() {
    if (children === null) {
      const supabase = createClient();
      const list = await childService.listChildren(supabase, household.id);
      setChildren(list);
      if (list.length === 0) return;
      setChildPickerFor(list[0].id);
      setActive("child-task");
      return;
    }
    if (children.length > 0) {
      setChildPickerFor(children[0].id);
      setActive("child-task");
    }
  }

  function close() {
    setActive(null);
    onClose();
  }

  return (
    <>
      <BottomSheet open={open && !active} onClose={onClose} title="Was möchtest du erstellen?">
        <div className="flex flex-col gap-2">
          <button
            onClick={() => setActive("task")}
            className="flex items-center gap-3 rounded-xl border border-border px-4 py-3.5 text-left"
          >
            <ListChecks className="text-accent" size={22} />
            <div>
              <p className="font-medium">Aufgabe</p>
              <p className="text-sm text-muted">Eine neue Aufgabe im Haushalt</p>
            </div>
          </button>
          <button
            onClick={() => setActive("shopping")}
            className="flex items-center gap-3 rounded-xl border border-border px-4 py-3.5 text-left"
          >
            <ShoppingCart className="text-accent" size={22} />
            <div>
              <p className="font-medium">Einkauf</p>
              <p className="text-sm text-muted">Artikel zur Einkaufsliste</p>
            </div>
          </button>
          <button
            onClick={chooseChildTask}
            className="flex items-center gap-3 rounded-xl border border-border px-4 py-3.5 text-left"
          >
            <Baby className="text-accent" size={22} />
            <div>
              <p className="font-medium">Kind-Aufgabe</p>
              <p className="text-sm text-muted">Aufgabe für oder über ein Kind</p>
            </div>
          </button>
        </div>
      </BottomSheet>

      <TaskCreateSheet
        open={active === "task"}
        onClose={close}
        defaultChildId={undefined}
      />
      <TaskCreateSheet
        open={active === "child-task"}
        onClose={close}
        defaultChildId={childPickerFor}
      />
      <AddShoppingItemSheet open={active === "shopping"} onClose={close} />
    </>
  );
}
