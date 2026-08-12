// Rule-based natural-language parser for the quick-create flow (spec #32/#33).
// Covers the documented example phrasings without calling an LLM. To swap in
// real AI parsing later, replace the body of `parseNaturalLanguageInput`
// with a call to your model of choice and keep the same return shape - no
// caller changes needed.

import { AREA_TEMPLATES, AREA_TASK_TEMPLATES } from "@/lib/templates";
import type { RecurrenceFrequency } from "@/lib/types/database";

export interface ParsedTaskInput {
  kind: "task" | "shopping";
  title: string;
  assignToSelf: boolean;
  assignToName?: string;
  areaName?: string;
  recurrence?: { frequency_type: RecurrenceFrequency; day_of_week?: number };
}

const WEEKDAYS: Record<string, number> = {
  sonntag: 0,
  montag: 1,
  dienstag: 2,
  mittwoch: 3,
  donnerstag: 4,
  freitag: 5,
  samstag: 6,
};

const SHOPPING_VERBS = ["kaufen", "besorgen", "einkaufen"];

function findArea(text: string): string | undefined {
  const lower = text.toLowerCase();
  for (const area of AREA_TEMPLATES) {
    if (lower.includes(area.name.toLowerCase())) return area.name;
  }
  for (const [key, tasks] of Object.entries(AREA_TASK_TEMPLATES)) {
    if (tasks.some((t) => lower.includes(t.toLowerCase().split(" ")[0]))) {
      const template = AREA_TEMPLATES.find((a) => a.key === key);
      if (template) return template.name;
    }
  }
  return undefined;
}

function findRecurrence(text: string): ParsedTaskInput["recurrence"] {
  const lower = text.toLowerCase();
  for (const [name, dow] of Object.entries(WEEKDAYS)) {
    if (lower.includes(`jeden ${name}`)) {
      return { frequency_type: "weekly", day_of_week: dow };
    }
  }
  if (lower.includes("jede woche") || lower.includes("wöchentlich")) {
    return { frequency_type: "weekly" };
  }
  if (lower.includes("jeden monat") || lower.includes("monatlich")) {
    return { frequency_type: "monthly" };
  }
  if (lower.includes("täglich") || lower.includes("jeden tag")) {
    return { frequency_type: "daily" };
  }
  return undefined;
}

export function parseNaturalLanguageInput(raw: string, memberFirstNames: string[]): ParsedTaskInput {
  const text = raw.trim();
  const lower = text.toLowerCase();

  const isShopping = SHOPPING_VERBS.some((v) => lower.includes(v));
  const assignToSelf = /\bauf mich\b|\bich mache\b|\bich übernehme\b/.test(lower);

  const mentionedName = memberFirstNames.find(
    (name) => name && lower.includes(name.toLowerCase())
  );

  let title = text
    .replace(/\bauf mich\b/gi, "")
    .replace(/\bich mache\b/gi, "")
    .replace(/\bsoll\b/gi, "")
    .trim();

  if (mentionedName) {
    title = title.replace(new RegExp(mentionedName, "gi"), "").trim();
  }

  const recurrence = findRecurrence(text);
  if (recurrence) {
    title = title
      .replace(/\bjeden \w+\b/gi, "")
      .replace(/\bjede woche\b|\bwöchentlich\b|\bjeden monat\b|\bmonatlich\b|\btäglich\b|\bjeden tag\b/gi, "")
      .trim();
  }

  title = title.replace(/\s{2,}/g, " ").replace(/^,|,$/g, "").trim();
  title = title.charAt(0).toUpperCase() + title.slice(1);

  return {
    kind: isShopping ? "shopping" : "task",
    title: title || text,
    assignToSelf: assignToSelf && !mentionedName,
    assignToName: mentionedName,
    areaName: findArea(text),
    recurrence,
  };
}
