"use client";

import { FREQUENCY_LABELS } from "@/services/recurringTaskService";
import type { MemberWithProfile } from "@/services/householdService";
import type { RecurrenceFrequency } from "@/lib/types/database";
import { Input } from "@/components/ui/Input";
import { MemberAvatar } from "@/components/MemberAvatar";
import { cn } from "@/lib/utils";

export interface RecurrenceValue {
  enabled: boolean;
  frequency_type: RecurrenceFrequency;
  interval: number;
  repeat_after_completion: boolean;
  rotation_enabled: boolean;
  rotation_members: string[];
}

export const DEFAULT_RECURRENCE: RecurrenceValue = {
  enabled: false,
  frequency_type: "weekly",
  interval: 1,
  repeat_after_completion: false,
  rotation_enabled: false,
  rotation_members: [],
};

const FREQUENCIES: RecurrenceFrequency[] = [
  "daily",
  "every_x_days",
  "weekly",
  "every_x_weeks",
  "monthly",
  "every_x_months",
  "yearly",
];

export function RecurrenceSelector({
  value,
  onChange,
  members,
}: {
  value: RecurrenceValue;
  onChange: (value: RecurrenceValue) => void;
  members: MemberWithProfile[];
}) {
  return (
    <div className="flex flex-col gap-4">
      <label className="flex items-center justify-between">
        <span className="text-sm font-medium">Wiederkehrende Aufgabe</span>
        <input
          type="checkbox"
          checked={value.enabled}
          onChange={(e) => onChange({ ...value, enabled: e.target.checked })}
          className="h-5 w-5 accent-[var(--accent)]"
        />
      </label>

      {value.enabled && (
        <>
          <label className="flex items-center justify-between">
            <span className="text-sm text-muted">Wiederholt nach Erledigung (statt festem Tag)</span>
            <input
              type="checkbox"
              checked={value.repeat_after_completion}
              onChange={(e) => onChange({ ...value, repeat_after_completion: e.target.checked })}
              className="h-5 w-5 accent-[var(--accent)]"
            />
          </label>

          {!value.repeat_after_completion && (
            <div className="flex flex-wrap gap-2">
              {FREQUENCIES.map((f) => (
                <button
                  key={f}
                  type="button"
                  onClick={() => onChange({ ...value, frequency_type: f })}
                  className={cn(
                    "rounded-full border px-3.5 py-2 text-sm",
                    value.frequency_type === f ? "border-accent bg-accent/10 text-accent" : "border-border"
                  )}
                >
                  {FREQUENCY_LABELS[f]}
                </button>
              ))}
            </div>
          )}

          {(value.repeat_after_completion ||
            value.frequency_type === "every_x_days" ||
            value.frequency_type === "every_x_weeks" ||
            value.frequency_type === "every_x_months") && (
            <div className="flex items-center gap-2">
              <span className="text-sm text-muted">
                {value.repeat_after_completion ? "Erneut nach" : "Alle"}
              </span>
              <Input
                type="number"
                min={1}
                value={value.interval}
                onChange={(e) => onChange({ ...value, interval: Math.max(1, Number(e.target.value)) })}
                className="w-20"
              />
              <span className="text-sm text-muted">
                {value.repeat_after_completion ? "Tagen" : "Einheiten"}
              </span>
            </div>
          )}

          <label className="flex items-center justify-between">
            <span className="text-sm font-medium">Zuständigkeit wechselt automatisch</span>
            <input
              type="checkbox"
              checked={value.rotation_enabled}
              onChange={(e) => onChange({ ...value, rotation_enabled: e.target.checked })}
              className="h-5 w-5 accent-[var(--accent)]"
            />
          </label>

          {value.rotation_enabled && (
            <div className="flex flex-col gap-2">
              <p className="text-xs text-muted">Reihenfolge der Rotation (antippen zum Hinzufügen)</p>
              <div className="flex flex-wrap gap-2">
                {members.map((m) => {
                  const idx = value.rotation_members.indexOf(m.user_id);
                  return (
                    <button
                      key={m.user_id}
                      type="button"
                      onClick={() =>
                        onChange({
                          ...value,
                          rotation_members: idx >= 0
                            ? value.rotation_members.filter((id) => id !== m.user_id)
                            : [...value.rotation_members, m.user_id],
                        })
                      }
                      className={cn(
                        "flex items-center gap-2 rounded-full border px-3 py-1.5 text-sm",
                        idx >= 0 ? "border-accent bg-accent/10 text-accent" : "border-border"
                      )}
                    >
                      <MemberAvatar profile={m.profile} size="sm" />
                      {m.profile.first_name}
                      {idx >= 0 && <span className="text-xs">#{idx + 1}</span>}
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
