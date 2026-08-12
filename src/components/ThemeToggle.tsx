"use client";

import { useEffect, useState } from "react";
import { Moon, Sun, SunMoon } from "lucide-react";
import { cn } from "@/lib/utils";

type ThemeChoice = "system" | "light" | "dark";
const STORAGE_KEY = "familyhub-theme";

export function ThemeToggle() {
  const [choice, setChoice] = useState<ThemeChoice>("system");

  useEffect(() => {
    // Reads the persisted choice on mount to match layout.tsx's inline
    // no-flash script; there's no render loop since this only runs once.
    const stored = localStorage.getItem(STORAGE_KEY);
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (stored === "light" || stored === "dark") setChoice(stored);
  }, []);

  function apply(next: ThemeChoice) {
    setChoice(next);
    if (next === "system") {
      localStorage.removeItem(STORAGE_KEY);
      document.documentElement.removeAttribute("data-theme");
    } else {
      localStorage.setItem(STORAGE_KEY, next);
      document.documentElement.setAttribute("data-theme", next);
    }
  }

  const options: { key: ThemeChoice; label: string; icon: typeof Sun }[] = [
    { key: "system", label: "System", icon: SunMoon },
    { key: "light", label: "Hell", icon: Sun },
    { key: "dark", label: "Dunkel", icon: Moon },
  ];

  return (
    <div className="flex gap-2">
      {options.map(({ key, label, icon: Icon }) => (
        <button
          key={key}
          onClick={() => apply(key)}
          className={cn(
            "flex flex-1 flex-col items-center gap-1.5 rounded-xl border px-3 py-3 text-xs font-medium",
            choice === key ? "border-accent bg-accent/10 text-accent" : "border-border text-muted"
          )}
        >
          <Icon size={18} />
          {label}
        </button>
      ))}
    </div>
  );
}
