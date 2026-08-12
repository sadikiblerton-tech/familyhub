"use client";

import { createBrowserClient } from "@supabase/ssr";

// Not parameterized with the hand-written `Database` type: supabase-js's
// generated-types generic is stricter than we can hand-maintain accurately
// (Functions/Enums/Relationships shapes), and a mismatch collapses every
// query's argument types to `never`. Row shapes are still fully typed via
// the interfaces in `@/lib/types/database` and the service layer's return
// types, so this only relaxes compile-time checking on raw `.from()` calls.
export function createClient() {
  return createBrowserClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
  );
}
