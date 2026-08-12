import type { DB } from "./types";
import { ServiceError } from "./types";
import type { Household, HouseholdMember, Profile } from "@/lib/types/database";

export type MemberWithProfile = HouseholdMember & { profile: Profile };

export const householdService = {
  async createHousehold(db: DB, name: string): Promise<Household> {
    const { data, error } = await db.rpc("create_household", { p_name: name });
    if (error) throw new ServiceError("Haushalt konnte nicht erstellt werden.", error);
    return data as unknown as Household;
  },

  async myHouseholds(db: DB): Promise<Household[]> {
    const { data, error } = await db
      .from("household_members")
      .select("household:households(*)")
      .order("joined_at", { ascending: true });
    if (error) throw new ServiceError("Haushalte konnten nicht geladen werden.", error);
    return (data ?? []).map((row) => row.household as unknown as Household).filter(Boolean);
  },

  async getHousehold(db: DB, householdId: string): Promise<Household> {
    const { data, error } = await db.from("households").select("*").eq("id", householdId).single();
    if (error) throw new ServiceError("Haushalt konnte nicht geladen werden.", error);
    return data;
  },

  async updateHousehold(db: DB, householdId: string, name: string) {
    const { data, error } = await db
      .from("households")
      .update({ name })
      .eq("id", householdId)
      .select()
      .single();
    if (error) throw new ServiceError("Haushalt konnte nicht gespeichert werden.", error);
    return data;
  },

  async listMembers(db: DB, householdId: string): Promise<MemberWithProfile[]> {
    const { data, error } = await db
      .from("household_members")
      .select("*, profile:profiles(*)")
      .eq("household_id", householdId)
      .order("joined_at", { ascending: true });
    if (error) throw new ServiceError("Mitglieder konnten nicht geladen werden.", error);
    return (data ?? []) as unknown as MemberWithProfile[];
  },

  async createInvite(db: DB, householdId: string) {
    const { data, error } = await db.rpc("create_household_invite", { p_household_id: householdId });
    if (error) throw new ServiceError("Einladung konnte nicht erstellt werden.", error);
    return data as unknown as { token: string; expires_at: string };
  },

  async getInviteInfo(db: DB, token: string) {
    const { data, error } = await db.rpc("get_invite_info", { p_token: token });
    if (error) throw new ServiceError("Einladung konnte nicht geladen werden.", error);
    const row = Array.isArray(data) ? data[0] : data;
    return row as { household_name: string | null; valid: boolean };
  },

  async joinViaInvite(db: DB, token: string): Promise<Household> {
    const { data, error } = await db.rpc("join_household_via_invite", { p_token: token });
    if (error) throw new ServiceError("Einladung ist ungültig oder abgelaufen.", error);
    return data as unknown as Household;
  },

  async removeMember(db: DB, householdId: string, userId: string) {
    const { error } = await db.rpc("remove_household_member", {
      p_household_id: householdId,
      p_user_id: userId,
    });
    if (error) throw new ServiceError("Mitglied konnte nicht entfernt werden.", error);
  },

  inviteShareUrl(token: string) {
    const base = process.env.NEXT_PUBLIC_SITE_URL ?? "";
    return `${base}/invite/${token}`;
  },
};
