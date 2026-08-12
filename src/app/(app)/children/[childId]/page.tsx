"use client";

import { use, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Pencil, Trash2 } from "lucide-react";
import { useHousehold } from "@/contexts/HouseholdContext";
import { useAreas } from "@/hooks/useAreas";
import { useUndoToast } from "@/hooks/useUndoToast";
import { useTaskActions } from "@/hooks/useTaskActions";
import { createClient } from "@/lib/supabase/client";
import { childService } from "@/services/childService";
import { TaskList } from "@/components/TaskList";
import { TaskDetailSheet } from "@/components/TaskDetailSheet";
import { ChildFormSheet } from "@/components/ChildFormSheet";
import { EmptyState } from "@/components/EmptyState";
import { initials } from "@/lib/utils";
import type { Child, Task } from "@/lib/types/database";

export default function ChildDetailPage({ params }: { params: Promise<{ childId: string }> }) {
  const { childId } = use(params);
  const router = useRouter();
  const { household, profile, members } = useHousehold();
  const { areas } = useAreas(household.id);
  const { toast, showUndo } = useUndoToast();

  const [child, setChild] = useState<Child | null>(null);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [editOpen, setEditOpen] = useState(false);
  const [selectedTask, setSelectedTask] = useState<Task | null>(null);

  const { complete, takeOver } = useTaskActions(household.id, profile.id, setTasks, showUndo);

  useEffect(() => {
    const supabase = createClient();
    childService.getChild(supabase, childId).then(setChild);
    childService.tasksForChild(supabase, childId).then(setTasks);
  }, [childId]);

  async function remove() {
    if (!confirm("Kinderprofil wirklich löschen?")) return;
    await childService.deleteChild(createClient(), childId);
    router.replace("/family");
  }

  if (!child) return <p className="pt-6 text-sm text-muted">Wird geladen…</p>;

  const open = tasks.filter((t) => t.status === "open");
  const keyFacts = [
    child.school_or_daycare && `Kita/Schule: ${child.school_or_daycare}`,
    child.clothing_size && `Kleidergröße ${child.clothing_size}`,
    child.shoe_size && `Schuhgröße ${child.shoe_size}`,
  ].filter(Boolean) as string[];

  return (
    <div className="pt-1">
      <button onClick={() => router.push("/family")} className="mb-3 text-sm text-muted">
        ← Familie
      </button>

      <div className="mb-6 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="flex h-14 w-14 items-center justify-center rounded-full bg-[#d9c2d8] text-lg font-semibold text-[#4a2c47]">
            {initials(child.name)}
          </div>
          <h1 className="text-2xl font-semibold">{child.name}</h1>
        </div>
        <div className="flex gap-1">
          <button onClick={() => setEditOpen(true)} aria-label="Bearbeiten" className="rounded-full p-2 text-muted hover:bg-surface-muted">
            <Pencil size={18} />
          </button>
          <button onClick={remove} aria-label="Löschen" className="rounded-full p-2 text-danger hover:bg-surface-muted">
            <Trash2 size={18} />
          </button>
        </div>
      </div>

      <section className="mb-7">
        <h2 className="mb-2.5 text-base font-semibold">Offen</h2>
        {open.length > 0 ? (
          <TaskList
            tasks={open}
            members={members}
            areas={areas}
            onComplete={complete}
            onTakeOver={takeOver}
            onOpen={setSelectedTask}
          />
        ) : (
          <EmptyState description="Keine offenen Aufgaben für dieses Kind." />
        )}
      </section>

      {(keyFacts.length > 0 || child.notes) && (
        <section>
          <h2 className="mb-2.5 text-base font-semibold">Wichtig</h2>
          <div className="flex flex-col gap-1.5 rounded-2xl border border-border bg-surface px-4 py-3.5 text-sm">
            {keyFacts.map((fact) => (
              <p key={fact}>{fact}</p>
            ))}
            {child.notes && <p className="text-muted">{child.notes}</p>}
          </div>
        </section>
      )}

      <ChildFormSheet
        open={editOpen}
        onClose={() => setEditOpen(false)}
        child={child}
        onSaved={setChild}
      />
      <TaskDetailSheet
        task={selectedTask}
        onClose={() => setSelectedTask(null)}
        onChanged={(updated) => {
          setTasks((prev) => prev.map((t) => (t.id === updated.id ? updated : t)));
          setSelectedTask(updated);
        }}
      />

      {toast}
    </div>
  );
}
