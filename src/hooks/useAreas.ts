"use client";

import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { areaService } from "@/services/areaService";
import type { Area } from "@/lib/types/database";

export function useAreas(householdId: string) {
  const [areas, setAreas] = useState<Area[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const supabase = createClient();
    let cancelled = false;
    areaService.listAreas(supabase, householdId).then((data) => {
      if (!cancelled) {
        setAreas(data);
        setLoading(false);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [householdId]);

  return { areas, setAreas, loading };
}
