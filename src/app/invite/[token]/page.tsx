"use client";

import { use, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { authService } from "@/services/authService";
import { householdService } from "@/services/householdService";
import { Button } from "@/components/ui/Button";

export default function InvitePage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = use(params);
  const router = useRouter();

  const [status, setStatus] = useState<"loading" | "valid" | "invalid" | "joining" | "joined">("loading");
  const [householdName, setHouseholdName] = useState<string | null>(null);
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const supabase = createClient();
    (async () => {
      const user = await authService.getCurrentUser(supabase);
      setIsAuthenticated(!!user);

      const info = await householdService.getInviteInfo(supabase, token);
      if (!info?.valid) {
        setStatus("invalid");
        return;
      }
      setHouseholdName(info.household_name);
      setStatus("valid");
    })();
  }, [token]);

  async function join() {
    setStatus("joining");
    setError(null);
    try {
      const supabase = createClient();
      await householdService.joinViaInvite(supabase, token);
      setStatus("joined");
      router.replace("/home");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Beitritt fehlgeschlagen.");
      setStatus("valid");
    }
  }

  return (
    <div className="flex min-h-dvh flex-col items-center justify-center px-6 text-center">
      <div className="w-full max-w-sm">
        {status === "loading" && <p className="text-muted">Einladung wird geladen…</p>}

        {status === "invalid" && (
          <>
            <h1 className="text-xl font-semibold">Einladung ungültig</h1>
            <p className="mt-2 text-muted">
              Dieser Link ist abgelaufen oder wurde bereits verwendet. Bitte frag nach einem neuen
              Einladungslink.
            </p>
          </>
        )}

        {(status === "valid" || status === "joining") && (
          <>
            <h1 className="text-xl font-semibold">Einladung zu {householdName}</h1>
            <p className="mt-2 text-muted">Du wurdest eingeladen, diesem Haushalt beizutreten.</p>
            {error && <p className="mt-3 text-sm text-danger">{error}</p>}
            {isAuthenticated ? (
              <Button size="lg" className="mt-6 w-full" disabled={status === "joining"} onClick={join}>
                {status === "joining" ? "Trete bei…" : "Beitreten"}
              </Button>
            ) : (
              <Button
                size="lg"
                className="mt-6 w-full"
                onClick={() => router.push(`/register?next=/invite/${token}`)}
              >
                Konto erstellen und beitreten
              </Button>
            )}
          </>
        )}
      </div>
    </div>
  );
}
