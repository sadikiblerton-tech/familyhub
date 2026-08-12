import type { SupabaseClient } from "@supabase/supabase-js";

// See src/lib/supabase/client.ts for why this is intentionally untyped.
export type DB = SupabaseClient;

export class ServiceError extends Error {
  constructor(message: string, public cause?: unknown) {
    super(message);
    this.name = "ServiceError";
  }
}

export function friendlyError(action: string): ServiceError {
  return new ServiceError(`${action} konnte nicht gespeichert werden. Bitte erneut versuchen.`);
}
