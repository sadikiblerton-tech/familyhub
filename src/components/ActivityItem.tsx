import { MemberAvatar } from "@/components/MemberAvatar";
import { ACTIVITY_LABELS } from "@/services/activityService";
import { relativeDay } from "@/lib/utils";
import type { ActivityLogEntry, Profile } from "@/lib/types/database";

export function ActivityItem({ entry, actor }: { entry: ActivityLogEntry; actor: Profile | null }) {
  const describe = ACTIVITY_LABELS[entry.action];
  return (
    <div className="flex items-start gap-3 py-2.5">
      <MemberAvatar profile={actor} size="sm" />
      <p className="text-sm">
        <span className="font-medium">{actor?.first_name ?? "Jemand"}</span>{" "}
        <span className="text-muted">{describe ? describe(entry.metadata) : entry.action}</span>{" "}
        <span className="text-xs text-muted">· {relativeDay(entry.created_at)}</span>
      </p>
    </div>
  );
}
