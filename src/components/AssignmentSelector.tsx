"use client";

import { MemberAvatar } from "@/components/MemberAvatar";
import type { MemberWithProfile } from "@/services/householdService";
import type { AssignmentType } from "@/lib/types/database";
import { cn } from "@/lib/utils";

export interface AssignmentValue {
  assignment_type: AssignmentType;
  assigned_user_id: string | null;
}

export function AssignmentSelector({
  members,
  currentUserId,
  value,
  onChange,
}: {
  members: MemberWithProfile[];
  currentUserId: string;
  value: AssignmentValue;
  onChange: (value: AssignmentValue) => void;
}) {
  const isSelected = (userId: string | null, type: AssignmentType) =>
    value.assignment_type === type && (type !== "person" || value.assigned_user_id === userId);

  return (
    <div className="flex flex-wrap gap-2">
      {members.map((m) => (
        <button
          key={m.user_id}
          type="button"
          onClick={() => onChange({ assignment_type: "person", assigned_user_id: m.user_id })}
          className={cn(
            "flex items-center gap-2 rounded-full border px-3 py-1.5 text-sm",
            isSelected(m.user_id, "person") ? "border-accent bg-accent/10 text-accent" : "border-border"
          )}
        >
          <MemberAvatar profile={m.profile} size="sm" />
          {m.user_id === currentUserId ? "Ich" : m.profile.first_name}
        </button>
      ))}
      <button
        type="button"
        onClick={() => onChange({ assignment_type: "shared", assigned_user_id: null })}
        className={cn(
          "rounded-full border px-3.5 py-2 text-sm",
          value.assignment_type === "shared" ? "border-accent bg-accent/10 text-accent" : "border-border"
        )}
      >
        Gemeinsam
      </button>
      <button
        type="button"
        onClick={() => onChange({ assignment_type: "unassigned", assigned_user_id: null })}
        className={cn(
          "rounded-full border px-3.5 py-2 text-sm",
          value.assignment_type === "unassigned" ? "border-accent bg-accent/10 text-accent" : "border-border"
        )}
      >
        Offen
      </button>
    </div>
  );
}
