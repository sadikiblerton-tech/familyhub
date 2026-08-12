"use client";

import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { areaService } from "@/services/areaService";
import type { Area } from "@/lib/types/database";
import { cn } from "@/lib/utils";

export function AreaSelector({
  householdId,
  value,
  onChange,
}: {
  householdId: string;
  value: string | null;
  onChange: (areaId: string | null) => void;
}) {
  const [areas, setAreas] = useState<Area[]>([]);

  useEffect(() => {
    const supabase = createClient();
    areaService.listAreas(supabase, householdId).then(setAreas);
  }, [householdId]);

  if (areas.length === 0) return null;

  return (
    <div className="flex flex-wrap gap-2">
      <button
        type="button"
        onClick={() => onChange(null)}
        className={cn(
          "rounded-full border px-3.5 py-2 text-sm",
          value === null ? "border-accent bg-accent/10 text-accent" : "border-border text-muted"
        )}
      >
        Kein Bereich
      </button>
      {areas.map((area) => (
        <button
          key={area.id}
          type="button"
          onClick={() => onChange(area.id)}
          className={cn(
            "rounded-full border px-3.5 py-2 text-sm",
            value === area.id ? "border-accent bg-accent/10 text-accent" : "border-border"
          )}
        >
          {area.name}
        </button>
      ))}
    </div>
  );
}
