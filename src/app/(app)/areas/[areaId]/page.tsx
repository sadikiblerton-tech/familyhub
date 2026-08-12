"use client";

import { use, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Pencil, Plus, Trash2 } from "lucide-react";
import { useHousehold } from "@/contexts/HouseholdContext";
import { useAreas } from "@/hooks/useAreas";
import { useRealtimeTasks } from "@/hooks/useRealtimeTasks";
import { useUndoToast } from "@/hooks/useUndoToast";
import { useTaskActions } from "@/hooks/useTaskActions";
import { areaService } from "@/services/areaService";
import { createClient } from "@/lib/supabase/client";
import { TaskList } from "@/components/TaskList";
import { TaskCreateSheet } from "@/components/TaskCreateSheet";
import { TaskDetailSheet } from "@/components/TaskDetailSheet";
import { EmptyState } from "@/components/EmptyState";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { relativeDay, fullName } from "@/lib/utils";
import type { Task } from "@/lib/types/database";

export default function AreaDetailPage({ params }: { params: Promise<{ areaId: string }> }) {
  const { areaId } = use(params);
  const router = useRouter();
  const { household, profile, members } = useHousehold();
  const { areas, setAreas } = useAreas(household.id);
  const { tasks, setTasks } = useRealtimeTasks(household.id, profile.id);
  const { toast, showUndo } = useUndoToast();
  const { complete, takeOver } = useTaskActions(household.id, profile.id, setTasks, showUndo);

  const [renaming, setRenaming] = useState(false);
  const [name, setName] = useState("");
  const [createOpen, setCreateOpen] = useState(false);
  const [selectedTask, setSelectedTask] = useState<Task | null>(null);

  const area = areas.find((a) => a.id === areaId);
  const areaTasks = useMemo(() => tasks.filter((t) => t.area_id === areaId), [tasks, areaId]);
  const open = areaTasks.filter((t) => t.status === "open");
  const recurringTitles = useMemo(
    () => [...new Set(areaTasks.filter((t) => t.recurring_rule_id).map((t) => t.title))],
    [areaTasks]
  );
  const recentlyDone = areaTasks
    .filter((t) => t.status === "done" && t.completed_at)
    .sort((a, b) => (b.completed_at! > a.completed_at! ? 1 : -1))
    .slice(0, 5);

  async function saveRename() {
    if (!area || !name.trim()) return;
    const updated = await areaService.renameArea(createClient(), area.id, name.trim());
    setAreas((prev) => prev.map((a) => (a.id === area.id ? updated : a)));
    setRenaming(false);
  }

  async function remove() {
    if (!area) return;
    await areaService.deleteArea(createClient(), area.id);
    router.replace("/areas");
  }

  if (!area) {
    return <p className="pt-6 text-sm text-muted">Bereich wird geladen…</p>;
  }

  return (
    <div className="pt-1">
      <button onClick={() => router.push("/areas")} className="mb-3 text-sm text-muted">
        ← Bereiche
      </button>

      <div className="mb-6 flex items-center justify-between">
        {renaming ? (
          <div className="flex flex-1 gap-2">
            <Input value={name} onChange={(e) => setName(e.target.value)} autoFocus />
            <Button size="md" onClick={saveRename}>
              Speichern
            </Button>
          </div>
        ) : (
          <h1 className="text-2xl font-semibold">{area.name}</h1>
        )}
        <div className="flex gap-1">
          <button
            onClick={() => {
              setName(area.name);
              setRenaming((v) => !v);
            }}
            aria-label="Umbenennen"
            className="rounded-full p-2 text-muted hover:bg-surface-muted"
          >
            <Pencil size={18} />
          </button>
          <button onClick={remove} aria-label="Löschen" className="rounded-full p-2 text-danger hover:bg-surface-muted">
            <Trash2 size={18} />
          </button>
        </div>
      </div>

      <section className="mb-7">
        <div className="mb-2.5 flex items-center justify-between">
          <h2 className="text-base font-semibold">Offen</h2>
          <button
            onClick={() => setCreateOpen(true)}
            className="flex items-center gap-1 text-sm font-medium text-accent"
          >
            <Plus size={16} /> Aufgabe
          </button>
        </div>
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
          <EmptyState description="Keine offenen Aufgaben in diesem Bereich." />
        )}
      </section>

      {recurringTitles.length > 0 && (
        <section className="mb-7">
          <h2 className="mb-2.5 text-base font-semibold">Wiederkehrend</h2>
          <div className="flex flex-wrap gap-2">
            {recurringTitles.map((title) => (
              <span key={title} className="rounded-full bg-surface-muted px-3.5 py-2 text-sm">
                {title}
              </span>
            ))}
          </div>
        </section>
      )}

      {recentlyDone.length > 0 && (
        <section>
          <h2 className="mb-2.5 text-base font-semibold text-muted">Zuletzt erledigt</h2>
          <div className="flex flex-col gap-1.5">
            {recentlyDone.map((t) => {
              const by = members.find((m) => m.user_id === t.completed_by)?.profile;
              return (
                <div key={t.id} className="flex items-center justify-between text-sm text-muted">
                  <span>{t.title}</span>
                  <span>
                    {by ? fullName(by.first_name, by.last_name) : ""} · {relativeDay(t.completed_at!)}
                  </span>
                </div>
              );
            })}
          </div>
        </section>
      )}

      <TaskCreateSheet
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        defaultAreaId={area.id}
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
