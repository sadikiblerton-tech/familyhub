"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ShoppingCart } from "lucide-react";
import { useHousehold } from "@/contexts/HouseholdContext";
import { useRealtimeTasks } from "@/hooks/useRealtimeTasks";
import { useAreas } from "@/hooks/useAreas";
import { useUndoToast } from "@/hooks/useUndoToast";
import { useTaskActions } from "@/hooks/useTaskActions";
import { TaskList } from "@/components/TaskList";
import { EmptyState } from "@/components/EmptyState";
import { createClient } from "@/lib/supabase/client";
import { shoppingService } from "@/services/shoppingService";
import type { ShoppingItem, Task } from "@/lib/types/database";

function Section({
  title,
  subtitle,
  children,
}: {
  title: string;
  subtitle?: string;
  children: React.ReactNode;
}) {
  return (
    <section className="mb-7">
      <div className="mb-2.5 flex items-baseline justify-between">
        <h2 className="text-base font-semibold">{title}</h2>
        {subtitle && <span className="text-xs text-muted">{subtitle}</span>}
      </div>
      {children}
    </section>
  );
}

export default function HomePage() {
  const router = useRouter();
  const { household, profile, members } = useHousehold();
  const { tasks, setTasks } = useRealtimeTasks(household.id, profile.id);
  const { areas } = useAreas(household.id);
  const { toast, showUndo } = useUndoToast();
  const { complete, takeOver } = useTaskActions(household.id, profile.id, setTasks, showUndo);

  const [shoppingItems, setShoppingItems] = useState<ShoppingItem[]>([]);

  useEffect(() => {
    const supabase = createClient();
    shoppingService.listItems(supabase, household.id, "open").then(setShoppingItems);
  }, [household.id]);

  const open = useMemo(() => tasks.filter((t) => t.status === "open"), [tasks]);
  const due = useMemo(
    () => open.filter((t) => t.due_date).sort((a, b) => (a.due_date! < b.due_date! ? -1 : 1)),
    [open]
  );
  const mine = useMemo(() => open.filter((t) => t.assigned_user_id === profile.id), [open, profile.id]);
  const others = members.filter((m) => m.user_id !== profile.id);
  const shared = useMemo(() => open.filter((t) => t.assignment_type === "shared"), [open]);
  const unassigned = useMemo(() => open.filter((t) => t.assignment_type === "unassigned"), [open]);

  const nothingOpen = open.length === 0;

  const onOpen = (task: Task) => {
    router.push(`/tasks?open=${task.id}`);
  };

  return (
    <div className="pt-1">
      {nothingOpen ? (
        <EmptyState description="Keine offenen Aufgaben im Haushalt." />
      ) : (
        <>
          {due.length > 0 && (
            <Section title="Fällig">
              <TaskList tasks={due} members={members} areas={areas} onComplete={complete} onTakeOver={takeOver} onOpen={onOpen} />
            </Section>
          )}

          <Section title="Meine Aufgaben" subtitle={`${mine.length} offen`}>
            {mine.length > 0 ? (
              <TaskList tasks={mine} members={members} areas={areas} onComplete={complete} onOpen={onOpen} />
            ) : (
              <p className="text-sm text-muted">Nichts offen für dich.</p>
            )}
          </Section>

          {others.map((member) => {
            const memberTasks = open.filter((t) => t.assigned_user_id === member.user_id);
            if (memberTasks.length === 0) return null;
            return (
              <Section key={member.user_id} title={member.profile.first_name} subtitle={`${memberTasks.length} offen`}>
                <TaskList tasks={memberTasks} members={members} areas={areas} onComplete={complete} onOpen={onOpen} />
              </Section>
            );
          })}

          {shared.length > 0 && (
            <Section title="Gemeinsam" subtitle={`${shared.length} offen`}>
              <TaskList tasks={shared} members={members} areas={areas} onComplete={complete} onOpen={onOpen} />
            </Section>
          )}

          {unassigned.length > 0 && (
            <Section title="Offen" subtitle={`${unassigned.length} Aufgaben ohne Zuständigkeit`}>
              <TaskList tasks={unassigned} members={members} areas={areas} onComplete={complete} onTakeOver={takeOver} onOpen={onOpen} />
            </Section>
          )}
        </>
      )}

      <Section title="Einkauf" subtitle={`${shoppingItems.length} Artikel`}>
        {shoppingItems.length > 0 ? (
          <div className="flex flex-col gap-2">
            {shoppingItems.slice(0, 4).map((item) => (
              <div key={item.id} className="flex items-center gap-3 rounded-2xl border border-border bg-surface px-4 py-3.5">
                <ShoppingCart size={16} className="text-muted" />
                <span className="text-sm font-medium">{item.name}</span>
              </div>
            ))}
            <Link href="/shopping" className="mt-1 text-sm font-medium text-accent">
              Zur Einkaufsliste
            </Link>
          </div>
        ) : (
          <p className="text-sm text-muted">Einkaufsliste ist leer.</p>
        )}
      </Section>

      {toast}
    </div>
  );
}
