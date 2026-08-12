import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function initials(firstName: string, lastName?: string | null) {
  const a = firstName?.[0] ?? "";
  const b = lastName?.[0] ?? "";
  return (a + b).toUpperCase() || "?";
}

export function fullName(firstName: string, lastName?: string | null) {
  return [firstName, lastName].filter(Boolean).join(" ");
}

const RELATIVE_DAY_FORMATTER = new Intl.RelativeTimeFormat("de", { numeric: "auto" });

export function relativeDay(dateIso: string): string {
  const date = new Date(dateIso);
  const today = new Date();
  const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
  const diffDays = Math.round(
    (startOfDay(date).getTime() - startOfDay(today).getTime()) / 86_400_000
  );
  if (Math.abs(diffDays) <= 6) {
    return RELATIVE_DAY_FORMATTER.format(diffDays, "day");
  }
  return date.toLocaleDateString("de-DE", { day: "2-digit", month: "short" });
}

export function weekdayLabel(dateIso: string): string {
  return new Date(dateIso).toLocaleDateString("de-DE", { weekday: "long" });
}
