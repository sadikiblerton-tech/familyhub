"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Home, ListChecks, ShoppingCart, Users } from "lucide-react";
import { cn } from "@/lib/utils";

const ITEMS = [
  { href: "/home", label: "Zuhause", icon: Home },
  { href: "/tasks", label: "Aufgaben", icon: ListChecks },
  { href: "/shopping", label: "Einkauf", icon: ShoppingCart },
  { href: "/family", label: "Familie", icon: Users },
];

export function BottomNavigation() {
  const pathname = usePathname();

  return (
    <nav
      aria-label="Hauptnavigation"
      className="safe-bottom fixed inset-x-0 bottom-0 z-30 flex border-t border-border bg-surface sm:hidden"
    >
      {ITEMS.map(({ href, label, icon: Icon }) => {
        const active = pathname === href || pathname.startsWith(`${href}/`);
        return (
          <Link
            key={href}
            href={href}
            aria-current={active ? "page" : undefined}
            className={cn(
              "flex flex-1 flex-col items-center gap-1 py-2.5 text-xs font-medium",
              active ? "text-accent" : "text-muted"
            )}
          >
            <Icon size={22} strokeWidth={active ? 2.5 : 2} />
            {label}
          </Link>
        );
      })}
    </nav>
  );
}

export function SidebarNavigation() {
  const pathname = usePathname();

  return (
    <nav aria-label="Hauptnavigation" className="hidden w-56 shrink-0 flex-col gap-1 py-6 sm:flex">
      {ITEMS.map(({ href, label, icon: Icon }) => {
        const active = pathname === href || pathname.startsWith(`${href}/`);
        return (
          <Link
            key={href}
            href={href}
            aria-current={active ? "page" : undefined}
            className={cn(
              "flex items-center gap-3 rounded-xl px-4 py-2.5 text-sm font-medium",
              active ? "bg-accent/10 text-accent" : "text-muted hover:bg-surface-muted"
            )}
          >
            <Icon size={20} />
            {label}
          </Link>
        );
      })}
    </nav>
  );
}
