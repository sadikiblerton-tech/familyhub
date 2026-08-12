"use client";

import { useState, type ReactNode } from "react";
import { Plus } from "lucide-react";
import { BottomNavigation, SidebarNavigation } from "@/components/BottomNavigation";
import { HouseholdHeader } from "@/components/HouseholdHeader";
import { QuickCreateSheet } from "@/components/QuickCreateSheet";

export function AppShell({ children }: { children: ReactNode }) {
  const [quickCreateOpen, setQuickCreateOpen] = useState(false);

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-1 sm:px-6">
      <SidebarNavigation />

      <div className="relative flex flex-1 flex-col">
        <div className="px-5 sm:px-0">
          <HouseholdHeader />
        </div>

        <main className="flex-1 px-5 pb-28 sm:px-0 sm:pb-12">{children}</main>

        <button
          onClick={() => setQuickCreateOpen(true)}
          aria-label="Schnell erstellen"
          className="fixed bottom-20 right-5 z-20 flex h-14 w-14 items-center justify-center rounded-full bg-accent text-accent-foreground shadow-lg transition-transform active:scale-95 sm:bottom-8 sm:right-8"
        >
          <Plus size={28} />
        </button>

        <BottomNavigation />
      </div>

      <QuickCreateSheet open={quickCreateOpen} onClose={() => setQuickCreateOpen(false)} />
    </div>
  );
}
