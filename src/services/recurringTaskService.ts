import type { DB } from "./types";
import { ServiceError } from "./types";
import type { RecurringRule, RecurrenceFrequency } from "@/lib/types/database";

export interface CreateRecurringRuleInput {
  household_id: string;
  frequency_type: RecurrenceFrequency;
  interval?: number;
  day_of_week?: number | null;
  day_of_month?: number | null;
  repeat_after_completion?: boolean;
  rotation_enabled?: boolean;
  rotation_members?: string[];
}

export const recurringTaskService = {
  async createRule(db: DB, input: CreateRecurringRuleInput): Promise<RecurringRule> {
    const { data, error } = await db
      .from("recurring_rules")
      .insert({
        household_id: input.household_id,
        frequency_type: input.frequency_type,
        interval: input.interval ?? 1,
        day_of_week: input.day_of_week ?? null,
        day_of_month: input.day_of_month ?? null,
        repeat_after_completion: input.repeat_after_completion ?? false,
        rotation_enabled: input.rotation_enabled ?? false,
        rotation_members: input.rotation_members ?? [],
      })
      .select()
      .single();
    if (error) throw new ServiceError("Wiederholung konnte nicht gespeichert werden.", error);
    return data;
  },

  async updateRule(db: DB, ruleId: string, patch: Partial<RecurringRule>) {
    const { data, error } = await db.from("recurring_rules").update(patch).eq("id", ruleId).select().single();
    if (error) throw new ServiceError("Wiederholung konnte nicht gespeichert werden.", error);
    return data;
  },

  async deactivateRule(db: DB, ruleId: string) {
    const { error } = await db.from("recurring_rules").update({ active: false }).eq("id", ruleId);
    if (error) throw new ServiceError("Wiederholung konnte nicht beendet werden.", error);
  },
};

export const FREQUENCY_LABELS: Record<RecurrenceFrequency, string> = {
  daily: "täglich",
  every_x_days: "alle X Tage",
  weekly: "wöchentlich",
  every_x_weeks: "alle X Wochen",
  monthly: "monatlich",
  every_x_months: "alle X Monate",
  yearly: "jährlich",
};
