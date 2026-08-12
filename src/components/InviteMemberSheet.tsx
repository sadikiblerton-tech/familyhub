"use client";

import { useState } from "react";
import { Copy, Share2 } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { householdService } from "@/services/householdService";
import { useHousehold } from "@/contexts/HouseholdContext";
import { BottomSheet } from "@/components/ui/BottomSheet";
import { Button } from "@/components/ui/Button";

export function InviteMemberSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { household } = useHousehold();
  const [inviteUrl, setInviteUrl] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [loading, setLoading] = useState(false);

  async function createInvite() {
    setLoading(true);
    try {
      const supabase = createClient();
      const invite = await householdService.createInvite(supabase, household.id);
      setInviteUrl(householdService.inviteShareUrl(invite.token));
    } finally {
      setLoading(false);
    }
  }

  async function share() {
    if (!inviteUrl) return;
    if (navigator.share) {
      try {
        await navigator.share({ title: "FamilyHub Einladung", url: inviteUrl });
        return;
      } catch {
        // user dismissed the native share sheet
      }
    }
    await navigator.clipboard.writeText(inviteUrl);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  return (
    <BottomSheet
      open={open}
      onClose={() => {
        setInviteUrl(null);
        onClose();
      }}
      title="Partner einladen"
    >
      <div className="flex flex-col gap-4">
        <p className="text-sm text-muted">
          Teile diesen Link per WhatsApp oder einer anderen App, um jemanden zu {household.name} einzuladen.
        </p>
        {inviteUrl ? (
          <>
            <div className="rounded-xl border border-border bg-surface-muted px-4 py-3 text-sm break-all">
              {inviteUrl}
            </div>
            <Button onClick={share} size="lg">
              <Share2 size={18} /> {copied ? "Kopiert" : "Einladung teilen"}
            </Button>
          </>
        ) : (
          <Button onClick={createInvite} disabled={loading} size="lg">
            <Copy size={18} /> {loading ? "Wird erstellt…" : "Einladungslink erstellen"}
          </Button>
        )}
      </div>
    </BottomSheet>
  );
}
