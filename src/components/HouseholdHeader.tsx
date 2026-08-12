"use client";

import Link from "next/link";
import { Search, Settings } from "lucide-react";
import { useHousehold } from "@/contexts/HouseholdContext";
import { MemberAvatar } from "@/components/MemberAvatar";

export function HouseholdHeader() {
  const { household, profile } = useHousehold();

  return (
    <header className="flex items-center justify-between px-5 py-4 sm:px-0">
      <div>
        <p className="text-xs font-medium uppercase tracking-wide text-muted">FamilyHub</p>
        <h1 className="text-xl font-semibold">{household.name}</h1>
      </div>
      <div className="flex items-center gap-2">
        <Link
          href="/search"
          aria-label="Suche"
          className="flex h-10 w-10 items-center justify-center rounded-full hover:bg-surface-muted"
        >
          <Search size={20} />
        </Link>
        <Link
          href="/settings"
          aria-label="Einstellungen"
          className="flex h-10 w-10 items-center justify-center rounded-full hover:bg-surface-muted"
        >
          <Settings size={20} />
        </Link>
        <Link href="/settings/profile" aria-label="Profil">
          <MemberAvatar profile={profile} size="sm" />
        </Link>
      </div>
    </header>
  );
}
