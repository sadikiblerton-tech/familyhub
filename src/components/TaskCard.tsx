"use client";

import { Check, Repeat } from "lucide-react";
import { MemberAvatar } from "@/components/MemberAvatar";
import { cn, relativeDay } from "@/lib/utils";
import type { MemberWithProfile } from "@/services/householdService";
import type { Task } from "@/lib/types/database";

export function TaskCard({
  task,
  members,
  areaName,
  onComplete,
  onTakeOver,
  onOpen,
}: {
  task: Task;
  members: MemberWithProfile[];
  areaName?: string;
  onComplete?: (task: Task) => void;
  onTakeOver?: (task: Task) => void;
  onOpen?: (task: Task) => void;
}) {
  const assignee = members.find((m) => m.user_id === task.assigned_user_id)?.profile ?? null;
  const isDone = task.status !== "open";

  return (
    <div
      className={cn(
        "flex items-center gap-3 rounded-2xl border border-border bg-surface px-4 py-3.5 transition-opacity",
        isDone && "opacity-60"
      )}
    >
      <button
        aria-label={isDone ? "Erledigt" : "Als erledigt markieren"}
        onClick={() => !isDone && onComplete?.(task)}
        className={cn(
          "flex h-7 w-7 shrink-0 items-center justify-center rounded-full border-2 transition-colors",
          isDone ? "border-positive bg-positive-bg text-positive" : "border-border hover:border-accent"
        )}
      >
        {isDone && <Check size={16} strokeWidth={3} />}
      </button>

      <button onClick={() => onOpen?.(task)} className="flex flex-1 flex-col items-start text-left">
        <span className={cn("text-sm font-medium", isDone && "line-through")}>{task.title}</span>
        <span className="mt-0.5 flex flex-wrap items-center gap-x-1.5 text-xs text-muted">
          {areaName && <span>{areaName}</span>}
          {areaName && task.due_date && <span>·</span>}
          {task.due_date && <span>fällig {relativeDay(task.due_date)}</span>}
          {task.recurring_rule_id && <Repeat size={12} className="text-muted" />}
        </span>
      </button>

      {task.assignment_type === "unassigned" && !isDone ? (
        <button
          onClick={() => onTakeOver?.(task)}
          className="shrink-0 rounded-full border border-accent px-3 py-1.5 text-xs font-medium text-accent"
        >
          Ich übernehme
        </button>
      ) : task.assignment_type === "shared" ? (
        <div className="flex shrink-0 -space-x-2">
          {members.slice(0, 3).map((m) => (
            <MemberAvatar key={m.user_id} profile={m.profile} size="sm" className="ring-2 ring-surface" />
          ))}
        </div>
      ) : (
        <MemberAvatar profile={assignee} size="sm" className="shrink-0" />
      )}
    </div>
  );
}
