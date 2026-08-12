"use client";

import { useEffect, useState } from "react";
import { Plus, UserPlus, UserMinus } from "lucide-react";
import { useHousehold } from "@/contexts/HouseholdContext";
import { useRealtimeTasks } from "@/hooks/useRealtimeTasks";
import { createClient } from "@/lib/supabase/client";
import { childService } from "@/services/childService";
import { householdService } from "@/services/householdService";
import { MemberAvatar } from "@/components/MemberAvatar";
import { ChildCard } from "@/components/ChildCard";
import { ChildFormSheet } from "@/components/ChildFormSheet";
import { InviteMemberSheet } from "@/components/InviteMemberSheet";
import { fullName } from "@/lib/utils";
import type { Child } from "@/lib/types/database";

export default function FamilyPage() {
  const { household, profile, members, isAdmin, refreshMembers } = useHousehold();
  const { tasks } = useRealtimeTasks(household.id, profile.id);
  const [children, setChildren] = useState<Child[]>([]);
  const [inviteOpen, setInviteOpen] = useState(false);
  const [childFormOpen, setChildFormOpen] = useState(false);

  useEffect(() => {
    const supabase = createClient();
    childService.listChildren(supabase, household.id).then(setChildren);
  }, [household.id]);

  async function removeMember(userId: string) {
    if (!confirm("Dieses Mitglied wirklich aus dem Haushalt entfernen?")) return;
    const supabase = createClient();
    await householdService.removeMember(supabase, household.id, userId);
    refreshMembers();
  }

  return (
    <div className="pt-1">
      <h1 className="mb-1 text-xl font-semibold">{household.name}</h1>

      <section className="mb-8 mt-6">
        <div className="mb-2.5 flex items-center justify-between">
          <h2 className="text-base font-semibold">Erwachsene</h2>
          {isAdmin && (
            <button
              onClick={() => setInviteOpen(true)}
              className="flex items-center gap-1 text-sm font-medium text-accent"
            >
              <UserPlus size={16} /> Einladen
            </button>
          )}
        </div>
        <div className="flex flex-col gap-2">
          {members.map((m) => (
            <div
              key={m.user_id}
              className="flex items-center justify-between rounded-2xl border border-border bg-surface px-4 py-3.5"
            >
              <div className="flex items-center gap-3">
                <MemberAvatar profile={m.profile} />
                <div>
                  <p className="font-medium">
                    {fullName(m.profile.first_name, m.profile.last_name)}
                    {m.user_id === profile.id && " (Du)"}
                  </p>
                  {m.role === "admin" && <p className="text-xs text-muted">Admin</p>}
                </div>
              </div>
              {isAdmin && m.user_id !== profile.id && (
                <button
                  onClick={() => removeMember(m.user_id)}
                  aria-label="Entfernen"
                  className="rounded-full p-2 text-danger hover:bg-surface-muted"
                >
                  <UserMinus size={18} />
                </button>
              )}
            </div>
          ))}
        </div>
      </section>

      <section>
        <div className="mb-2.5 flex items-center justify-between">
          <h2 className="text-base font-semibold">Kinder</h2>
          <button
            onClick={() => setChildFormOpen(true)}
            className="flex items-center gap-1 text-sm font-medium text-accent"
          >
            <Plus size={16} /> Kind hinzufügen
          </button>
        </div>
        {children.length === 0 ? (
          <p className="text-sm text-muted">Noch keine Kinderprofile.</p>
        ) : (
          <div className="flex flex-col gap-2">
            {children.map((child) => (
              <ChildCard
                key={child.id}
                child={child}
                openCount={tasks.filter((t) => t.related_child_id === child.id && t.status === "open").length}
              />
            ))}
          </div>
        )}
      </section>

      <InviteMemberSheet open={inviteOpen} onClose={() => setInviteOpen(false)} />
      <ChildFormSheet
        open={childFormOpen}
        onClose={() => setChildFormOpen(false)}
        onSaved={(child) => setChildren((prev) => [...prev, child])}
      />
    </div>
  );
}
