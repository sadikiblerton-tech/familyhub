"use client";

import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { authService } from "@/services/authService";
import type { Profile } from "@/lib/types/database";

export function useCurrentUser() {
  const [profile, setProfile] = useState<Profile | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const supabase = createClient();
    let cancelled = false;

    async function load() {
      const user = await authService.getCurrentUser(supabase);
      if (!user) {
        if (!cancelled) {
          setProfile(null);
          setLoading(false);
        }
        return;
      }
      const p = await authService.getProfile(supabase, user.id);
      if (!cancelled) {
        setProfile(p);
        setLoading(false);
      }
    }

    load();
    return () => {
      cancelled = true;
    };
  }, []);

  return { profile, loading };
}
