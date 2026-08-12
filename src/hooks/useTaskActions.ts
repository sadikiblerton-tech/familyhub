"use client";

import { createClient } from "@/lib/supabase/client";
import { taskService } from "@/services/taskService";
import { activityService } from "@/services/activityService";
import type { Task } from "@/lib/types/database";
import type { Dispatch, SetStateAction } from "react";

export function useTaskActions(
  householdId: string,
  userId: string,
  setTasks: Dispatch<SetStateAction<Task[]>>,
  showUndo: (message: string, onUndo: () => void) => void
) {
  async function complete(task: Task) {
    const supabase = createClient();
    setTasks((prev) => prev.map((t) => (t.id === task.id ? { ...t, status: "done" } : t)));
    const updated = await taskService.completeTask(supabase, task.id, userId);
    setTasks((prev) => prev.map((t) => (t.id === task.id ? updated : t)));

    await activityService.log(supabase, {
      household_id: householdId,
      user_id: userId,
      action: "task_completed",
      entity_type: "task",
      entity_id: task.id,
      metadata: { title: task.title },
    });

    showUndo(`"${task.title}" erledigt`, async () => {
      const reverted = await taskService.undoCompletion(supabase, task.id);
      setTasks((prev) => {
        const withoutGeneratedSibling = prev.filter(
          (t) => !(t.recurring_rule_id === task.recurring_rule_id && t.status === "open" && t.id !== task.id)
        );
        return withoutGeneratedSibling.map((t) => (t.id === task.id ? reverted : t));
      });
    });
  }

  async function takeOver(task: Task) {
    const supabase = createClient();
    setTasks((prev) =>
      prev.map((t) =>
        t.id === task.id ? { ...t, assigned_user_id: userId, assignment_type: "person" } : t
      )
    );
    const updated = await taskService.takeOver(supabase, task.id, userId);
    setTasks((prev) => prev.map((t) => (t.id === task.id ? updated : t)));

    await activityService.log(supabase, {
      household_id: householdId,
      user_id: userId,
      action: "task_taken_over",
      entity_type: "task",
      entity_id: task.id,
      metadata: { title: task.title },
    });
  }

  return { complete, takeOver };
}
