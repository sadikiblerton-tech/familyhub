"use client";

import { TaskCard } from "@/components/TaskCard";
import type { MemberWithProfile } from "@/services/householdService";
import type { Area, Task } from "@/lib/types/database";

export function TaskList({
  tasks,
  members,
  areas = [],
  onComplete,
  onTakeOver,
  onOpen,
}: {
  tasks: Task[];
  members: MemberWithProfile[];
  areas?: Area[];
  onComplete?: (task: Task) => void;
  onTakeOver?: (task: Task) => void;
  onOpen?: (task: Task) => void;
}) {
  return (
    <div className="flex flex-col gap-2">
      {tasks.map((task) => (
        <TaskCard
          key={task.id}
          task={task}
          members={members}
          areaName={areas.find((a) => a.id === task.area_id)?.name}
          onComplete={onComplete}
          onTakeOver={onTakeOver}
          onOpen={onOpen}
        />
      ))}
    </div>
  );
}
