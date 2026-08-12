"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { ChevronRight, LogOut } from "lucide-react";
import { useHousehold } from "@/contexts/HouseholdContext";
import { createClient } from "@/lib/supabase/client";
import { authService } from "@/services/authService";
import { notificationService } from "@/services/notificationService";
import { ThemeToggle } from "@/components/ThemeToggle";
import { Input } from "@/components/ui/Input";
import { Button } from "@/components/ui/Button";
import type { NotificationPreferences } from "@/lib/types/database";

const NOTIFICATION_TOGGLES: { key: keyof NotificationPreferences; label: string }[] = [
  { key: "task_assigned", label: "Dir wurde eine Aufgabe zugewiesen" },
  { key: "task_handed_off", label: "Eine Aufgabe wurde dir weitergegeben" },
  { key: "task_due", label: "Eine Aufgabe mit Frist ist fällig" },
  { key: "member_joined", label: "Ein Haushaltsmitglied ist beigetreten" },
];

export default function SettingsPage() {
  const router = useRouter();
  const { household, profile, isAdmin } = useHousehold();
  const [householdName, setHouseholdName] = useState(household.name);
  const [prefs, setPrefs] = useState<NotificationPreferences | null>(null);

  useEffect(() => {
    const supabase = createClient();
    notificationService.getPreferences(supabase, profile.id).then(setPrefs);
  }, [profile.id]);

  async function saveHouseholdName() {
    if (!householdName.trim() || householdName === household.name) return;
    const supabase = createClient();
    await supabase.from("households").update({ name: householdName.trim() }).eq("id", household.id);
  }

  async function togglePref(key: keyof NotificationPreferences) {
    if (!prefs) return;
    const next = { ...prefs, [key]: !prefs[key] };
    setPrefs(next);
    const supabase = createClient();
    await notificationService.updatePreferences(supabase, profile.id, { [key]: next[key] });
  }

  async function deleteHousehold() {
    if (!confirm(`${household.name} und alle zugehörigen Daten werden unwiderruflich gelöscht. Fortfahren?`)) return;
    const supabase = createClient();
    await supabase.from("households").delete().eq("id", household.id);
    router.replace("/onboarding");
    router.refresh();
  }

  async function signOut() {
    const supabase = createClient();
    await authService.signOut(supabase);
    router.replace("/login");
    router.refresh();
  }

  return (
    <div className="pt-1">
      <h1 className="mb-6 text-xl font-semibold">Einstellungen</h1>

      <section className="mb-8">
        <h2 className="mb-3 text-sm font-semibold text-muted">Haushalt</h2>
        <div className="flex gap-2">
          <Input
            value={householdName}
            onChange={(e) => setHouseholdName(e.target.value)}
            onBlur={saveHouseholdName}
            disabled={!isAdmin}
          />
        </div>
        <Link href="/areas" className="mt-3 flex items-center justify-between rounded-xl border border-border px-4 py-3">
          <span className="text-sm">Bereiche verwalten</span>
          <ChevronRight size={18} className="text-muted" />
        </Link>
        <Link href="/activity" className="mt-2 flex items-center justify-between rounded-xl border border-border px-4 py-3">
          <span className="text-sm">Aktivitätsverlauf</span>
          <ChevronRight size={18} className="text-muted" />
        </Link>
        {isAdmin && (
          <Button variant="danger" onClick={deleteHousehold} className="mt-3 w-full">
            Haushalt löschen
          </Button>
        )}
      </section>

      <section className="mb-8">
        <h2 className="mb-3 text-sm font-semibold text-muted">Darstellung</h2>
        <ThemeToggle />
      </section>

      <section className="mb-8">
        <h2 className="mb-3 text-sm font-semibold text-muted">Benachrichtigungen</h2>
        <div className="flex flex-col gap-2">
          {NOTIFICATION_TOGGLES.map(({ key, label }) => (
            <label
              key={key}
              className="flex items-center justify-between rounded-xl border border-border px-4 py-3"
            >
              <span className="text-sm">{label}</span>
              <input
                type="checkbox"
                checked={Boolean(prefs?.[key])}
                onChange={() => togglePref(key)}
                className="h-5 w-5 accent-[var(--accent)]"
              />
            </label>
          ))}
        </div>
      </section>

      <section className="mb-8">
        <h2 className="mb-3 text-sm font-semibold text-muted">Konto</h2>
        <Link href="/settings/profile" className="flex items-center justify-between rounded-xl border border-border px-4 py-3">
          <span className="text-sm">Profil bearbeiten</span>
          <ChevronRight size={18} className="text-muted" />
        </Link>
      </section>

      <Button variant="secondary" onClick={signOut} className="w-full">
        <LogOut size={18} /> Abmelden
      </Button>

      <p className="mt-8 text-center text-xs text-muted">
        Für Datenexport oder Kontolöschung wende dich an eine Person mit Admin-Rechten im Haushalt.
      </p>
    </div>
  );
}
