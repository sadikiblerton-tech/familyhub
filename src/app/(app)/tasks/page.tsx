"use client";

import { Suspense, useMemo, useState } from "react";
import { useSearchParams, useRouter } from "next/navigation";
import { useHousehold } from "@/contexts/HouseholdContext";
import { useRealtimeTasks } from "@/hooks/useRealtimeTasks";
import { useAreas } from "@/hooks/useAreas";
import { useUndoToast } from "@/hooks/useUndoToast";
import { useTaskActions } from "@/hooks/useTaskActions";
import { TaskList } from "@/components/TaskList";
import { TaskDetailSheet } from "@/components/TaskDetailSheet";
import { EmptyState } from "@/components/EmptyState";
import { cn } from "@/lib/utils";
import type { Task } from "@/lib/types/database";
import type { TaskFilter } from "@/services/taskService";

const FILTERS: { key: TaskFilter | "all"; label: string }[] = [
  { key: "mine", label: "Meine" },
  { key: "all", label: "Alle" },
  { key: "shared", label: "Gemeinsam" },
  { key: "open", label: "Offen" },
  { key: "done", label: "Erledigt" },
];

export default function TasksPage() {
  return (
    <Suspense fallback={null}>
      <TasksPageContent />
    </Suspense>
  );
}

function TasksPageContent() {
  const { household, profile, members } = useHousehold();
  const { tasks, setTasks } = useRealtimeTasks(household.id, profile.id);
  const { areas } = useAreas(household.id);
  const { toast, showUndo } = useUndoToast();
  const { complete, takeOver } = useTaskActions(household.id, profile.id, setTasks, showUndo);

  const searchParams = useSearchParams();
  const router = useRouter();

  const [filter, setFilter] = useState<TaskFilter | "all">("open");
  const [areaFilter, setAreaFilter] = useState<string>("");
  const [personFilter, setPersonFilter] = useState<string>("");
  const [clickedTask, setClickedTask] = useState<Task | null>(null);

  const openId = searchParams.get("open");
  const openTask = useMemo(
    () => (openId ? tasks.find((t) => t.id === openId) ?? null : null),
    [openId, tasks]
  );
  const selectedTask = clickedTask ?? openTask;

  const filtered = useMemo(() => {
    let result = tasks;
    switch (filter) {
      case "mine":
        result = result.filter((t) => t.assigned_user_id === profile.id && t.status === "open");
        break;
      case "shared":
        result = result.filter((t) => t.assignment_type === "shared");
        break;
      case "open":
        result = result.filter((t) => t.status === "open");
        break;
      case "done":
        result = result.filter((t) => t.status === "done");
        break;
      default:
        break;
    }
    if (areaFilter) result = result.filter((t) => t.area_id === areaFilter);
    if (personFilter) result = result.filter((t) => t.assigned_user_id === personFilter);
    return result;
  }, [tasks, filter, areaFilter, personFilter, profile.id]);

  return (
    <div className="pt-1">
      <div className="mb-4 flex gap-2 overflow-x-auto pb-1">
        {FILTERS.map((f) => (
          <button
            key={f.key}
            onClick={() => setFilter(f.key)}
            className={cn(
              "shrink-0 rounded-full px-4 py-2 text-sm font-medium",
              filter === f.key ? "bg-accent text-accent-foreground" : "bg-surface-muted text-muted"
            )}
          >
            {f.label}
          </button>
        ))}
      </div>

      <div className="mb-5 flex gap-2">
        <select
          value={areaFilter}
          onChange={(e) => setAreaFilter(e.target.value)}
          className="h-10 rounded-lg border border-border bg-surface px-3 text-sm"
        >
          <option value="">Alle Bereiche</option>
          {areas.map((a) => (
            <option key={a.id} value={a.id}>
              {a.name}
            </option>
          ))}
        </select>
        <select
          value={personFilter}
          onChange={(e) => setPersonFilter(e.target.value)}
          className="h-10 rounded-lg border border-border bg-surface px-3 text-sm"
        >
          <option value="">Alle Personen</option>
          {members.map((m) => (
            <option key={m.user_id} value={m.user_id}>
              {m.profile.first_name}
            </option>
          ))}
        </select>
      </div>

      {filtered.length === 0 ? (
        <EmptyState description="Keine Aufgaben in dieser Ansicht." />
      ) : (
        <TaskList
          tasks={filtered}
          members={members}
          areas={areas}
          onComplete={complete}
          onTakeOver={takeOver}
          onOpen={(task) => {
            setClickedTask(task);
            router.replace(`/tasks?open=${task.id}`, { scroll: false });
          }}
        />
      )}

      <TaskDetailSheet
        task={selectedTask}
        onClose={() => {
          setClickedTask(null);
          router.replace("/tasks", { scroll: false });
        }}
        onChanged={(updated) => {
          setTasks((prev) => prev.map((t) => (t.id === updated.id ? updated : t)));
          setClickedTask(updated);
        }}
      />

      {toast}
    </div>
  );
}
