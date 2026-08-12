"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useHousehold } from "@/contexts/HouseholdContext";
import { createClient } from "@/lib/supabase/client";
import { authService } from "@/services/authService";
import { householdService } from "@/services/householdService";
import { MemberAvatar } from "@/components/MemberAvatar";
import { Button } from "@/components/ui/Button";
import { Input, Label } from "@/components/ui/Input";

export default function ProfileSettingsPage() {
  const router = useRouter();
  const { household, profile } = useHousehold();
  const [firstName, setFirstName] = useState(profile.first_name);
  const [lastName, setLastName] = useState(profile.last_name ?? "");
  const [avatarUrl, setAvatarUrl] = useState(profile.avatar_url);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save() {
    setSaving(true);
    setError(null);
    try {
      const supabase = createClient();
      await authService.updateProfile(supabase, profile.id, {
        first_name: firstName.trim(),
        last_name: lastName.trim() || null,
      });
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Profil konnte nicht gespeichert werden.");
    } finally {
      setSaving(false);
    }
  }

  async function uploadAvatar(file: File) {
    setUploading(true);
    try {
      const supabase = createClient();
      const path = `${profile.id}/avatar-${Date.now()}.${file.name.split(".").pop()}`;
      const { error: uploadError } = await supabase.storage.from("avatars").upload(path, file, {
        upsert: true,
        contentType: file.type,
      });
      if (uploadError) throw uploadError;
      const { data } = supabase.storage.from("avatars").getPublicUrl(path);
      await authService.updateProfile(supabase, profile.id, { avatar_url: data.publicUrl });
      setAvatarUrl(data.publicUrl);
    } finally {
      setUploading(false);
    }
  }

  async function leaveHousehold() {
    if (!confirm(`${household.name} wirklich verlassen?`)) return;
    const supabase = createClient();
    await householdService.removeMember(supabase, household.id, profile.id);
    router.replace("/onboarding");
    router.refresh();
  }

  async function deleteAccount() {
    if (!confirm("Dein Konto und alle persönlichen Daten werden dauerhaft gelöscht. Fortfahren?")) return;
    const res = await fetch("/api/account", { method: "DELETE" });
    if (res.ok) {
      router.replace("/login");
    } else {
      const body = await res.json().catch(() => ({}));
      setError(body.error ?? "Konto konnte nicht gelöscht werden.");
    }
  }

  return (
    <div className="pt-1">
      <button onClick={() => router.back()} className="mb-3 text-sm text-muted">
        ← Zurück
      </button>
      <h1 className="mb-6 text-xl font-semibold">Profil</h1>

      <div className="mb-6 flex items-center gap-4">
        <MemberAvatar profile={{ ...profile, avatar_url: avatarUrl }} size="lg" />
        <label className="cursor-pointer text-sm font-medium text-accent">
          {uploading ? "Wird hochgeladen…" : "Foto ändern"}
          <input
            type="file"
            accept="image/*"
            className="hidden"
            disabled={uploading}
            onChange={(e) => e.target.files?.[0] && uploadAvatar(e.target.files[0])}
          />
        </label>
      </div>

      <div className="flex flex-col gap-4">
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="fn">Vorname</Label>
          <Input id="fn" value={firstName} onChange={(e) => setFirstName(e.target.value)} />
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="ln">Nachname</Label>
          <Input id="ln" value={lastName} onChange={(e) => setLastName(e.target.value)} />
        </div>
        {error && <p className="text-sm text-danger">{error}</p>}
        <Button onClick={save} disabled={saving || !firstName.trim()}>
          {saving ? "Wird gespeichert…" : "Speichern"}
        </Button>
      </div>

      <div className="mt-10 flex flex-col gap-2">
        <Button variant="secondary" onClick={leaveHousehold}>
          {household.name} verlassen
        </Button>
        <Button variant="danger" onClick={deleteAccount}>
          Konto löschen
        </Button>
      </div>
    </div>
  );
}
