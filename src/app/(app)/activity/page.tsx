"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useHousehold } from "@/contexts/HouseholdContext";
import { createClient } from "@/lib/supabase/client";
import { activityService } from "@/services/activityService";
import { ActivityItem } from "@/components/ActivityItem";
import { EmptyState } from "@/components/EmptyState";
import type { ActivityLogEntry } from "@/lib/types/database";

export default function ActivityPage() {
  const router = useRouter();
  const { household, members } = useHousehold();
  const [entries, setEntries] = useState<ActivityLogEntry[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const supabase = createClient();
    activityService.listForHousehold(supabase, household.id, 50).then((data) => {
      setEntries(data);
      setLoading(false);
    });
  }, [household.id]);

  return (
    <div className="pt-1">
      <button onClick={() => router.back()} className="mb-3 text-sm text-muted">
        ← Zurück
      </button>
      <h1 className="mb-5 text-xl font-semibold">Aktivität</h1>

      {!loading && entries.length === 0 ? (
        <EmptyState description="Noch keine Aktivität im Haushalt." />
      ) : (
        <div className="divide-y divide-border">
          {entries.map((entry) => (
            <ActivityItem
              key={entry.id}
              entry={entry}
              actor={members.find((m) => m.user_id === entry.user_id)?.profile ?? null}
            />
          ))}
        </div>
      )}
    </div>
  );
}
