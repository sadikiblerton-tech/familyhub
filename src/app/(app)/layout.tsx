import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { HouseholdProvider } from "@/contexts/HouseholdContext";
import { AppShell } from "@/components/AppShell";
import type { Profile, Household } from "@/lib/types/database";
import type { MemberWithProfile } from "@/services/householdService";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const supabase = await createClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) redirect("/login");

  const { data: profile } = await supabase.from("profiles").select("*").eq("id", user.id).single();
  if (!profile) redirect("/login");

  const { data: membership } = await supabase
    .from("household_members")
    .select("household_id")
    .eq("user_id", user.id)
    .order("joined_at", { ascending: true })
    .limit(1)
    .maybeSingle();

  if (!membership) redirect("/onboarding");

  const { data: household } = await supabase
    .from("households")
    .select("*")
    .eq("id", membership.household_id)
    .single();

  if (!household) redirect("/onboarding");

  const { data: members } = await supabase
    .from("household_members")
    .select("*, profile:profiles(*)")
    .eq("household_id", household.id)
    .order("joined_at", { ascending: true });

  return (
    <HouseholdProvider
      household={household as Household}
      profile={profile as Profile}
      initialMembers={(members ?? []) as unknown as MemberWithProfile[]}
    >
      <AppShell>{children}</AppShell>
    </HouseholdProvider>
  );
}
