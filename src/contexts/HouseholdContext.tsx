"use client";

import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { createClient } from "@/lib/supabase/client";
import { householdService, type MemberWithProfile } from "@/services/householdService";
import type { Household, Profile } from "@/lib/types/database";

interface HouseholdContextValue {
  household: Household;
  profile: Profile;
  members: MemberWithProfile[];
  isAdmin: boolean;
  refreshMembers: () => Promise<void>;
}

const HouseholdContext = createContext<HouseholdContextValue | null>(null);

export function HouseholdProvider({
  household,
  profile,
  initialMembers,
  children,
}: {
  household: Household;
  profile: Profile;
  initialMembers: MemberWithProfile[];
  children: ReactNode;
}) {
  const [members, setMembers] = useState(initialMembers);

  async function refreshMembers() {
    const supabase = createClient();
    const fresh = await householdService.listMembers(supabase, household.id);
    setMembers(fresh);
  }

  useEffect(() => {
    const supabase = createClient();
    const channel = supabase
      .channel(`household-members-${household.id}`)
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "household_members", filter: `household_id=eq.${household.id}` },
        () => {
          refreshMembers();
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [household.id]);

  const isAdmin = members.some((m) => m.user_id === profile.id && m.role === "admin");

  return (
    <HouseholdContext.Provider value={{ household, profile, members, isAdmin, refreshMembers }}>
      {children}
    </HouseholdContext.Provider>
  );
}

export function useHousehold() {
  const ctx = useContext(HouseholdContext);
  if (!ctx) throw new Error("useHousehold must be used within HouseholdProvider");
  return ctx;
}
