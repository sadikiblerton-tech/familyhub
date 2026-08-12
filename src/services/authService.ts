import type { DB } from "./types";
import { ServiceError } from "./types";

export interface SignUpInput {
  email: string;
  password: string;
  firstName: string;
  lastName?: string;
}

export const authService = {
  async signUp(db: DB, input: SignUpInput) {
    const { data, error } = await db.auth.signUp({
      email: input.email,
      password: input.password,
      options: {
        data: { first_name: input.firstName, last_name: input.lastName ?? null },
      },
    });
    if (error) throw new ServiceError(error.message, error);
    return data;
  },

  async signIn(db: DB, email: string, password: string) {
    const { data, error } = await db.auth.signInWithPassword({ email, password });
    if (error) throw new ServiceError("E-Mail oder Passwort ist falsch.", error);
    return data;
  },

  async signOut(db: DB) {
    const { error } = await db.auth.signOut();
    if (error) throw new ServiceError(error.message, error);
  },

  async getCurrentUser(db: DB) {
    const { data, error } = await db.auth.getUser();
    if (error) return null;
    return data.user;
  },

  async getProfile(db: DB, userId: string) {
    const { data, error } = await db.from("profiles").select("*").eq("id", userId).single();
    if (error) throw new ServiceError("Profil konnte nicht geladen werden.", error);
    return data;
  },

  async updateProfile(db: DB, userId: string, patch: { first_name?: string; last_name?: string | null; avatar_url?: string | null }) {
    const { data, error } = await db.from("profiles").update(patch).eq("id", userId).select().single();
    if (error) throw new ServiceError("Profil konnte nicht gespeichert werden.", error);
    return data;
  },
};
