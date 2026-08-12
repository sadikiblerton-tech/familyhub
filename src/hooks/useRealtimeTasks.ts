"use client";

import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { taskService } from "@/services/taskService";
import type { Task } from "@/lib/types/database";

export function useRealtimeTasks(householdId: string, currentUserId: string) {
  const [tasks, setTasks] = useState<Task[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const supabase = createClient();
    let cancelled = false;

    taskService
      .listTasks(supabase, { householdId, currentUserId, filter: "all" })
      .then((data) => {
        if (!cancelled) {
          setTasks(data);
          setLoading(false);
        }
      })
      .catch(() => !cancelled && setLoading(false));

    const channel = supabase
      .channel(`tasks-${householdId}`)
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "tasks", filter: `household_id=eq.${householdId}` },
        (payload) => {
          setTasks((prev) => {
            if (payload.eventType === "INSERT") {
              const row = payload.new as Task;
              return prev.some((t) => t.id === row.id) ? prev : [row, ...prev];
            }
            if (payload.eventType === "UPDATE") {
              const row = payload.new as Task;
              return prev.map((t) => (t.id === row.id ? row : t));
            }
            if (payload.eventType === "DELETE") {
              const row = payload.old as Task;
              return prev.filter((t) => t.id !== row.id);
            }
            return prev;
          });
        }
      )
      .subscribe();

    return () => {
      cancelled = true;
      supabase.removeChannel(channel);
    };
  }, [householdId, currentUserId]);

  return { tasks, setTasks, loading };
}
