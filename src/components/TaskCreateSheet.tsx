"use client";

import { useState } from "react";
import { Sparkles, ChevronDown, ChevronUp } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { taskService } from "@/services/taskService";
import { recurringTaskService } from "@/services/recurringTaskService";
import { activityService } from "@/services/activityService";
import { childService } from "@/services/childService";
import { parseNaturalLanguageInput } from "@/services/nlTaskParser";
import { useHousehold } from "@/contexts/HouseholdContext";
import { BottomSheet } from "@/components/ui/BottomSheet";
import { Button } from "@/components/ui/Button";
import { Input, Label, Textarea } from "@/components/ui/Input";
import { AssignmentSelector, type AssignmentValue } from "@/components/AssignmentSelector";
import { AreaSelector } from "@/components/AreaSelector";
import { RecurrenceSelector, DEFAULT_RECURRENCE, type RecurrenceValue } from "@/components/RecurrenceSelector";
import type { Child, Task } from "@/lib/types/database";

export function TaskCreateSheet({
  open,
  onClose,
  defaultChildId,
  defaultAreaId,
  onCreated,
}: {
  open: boolean;
  onClose: () => void;
  defaultChildId?: string;
  defaultAreaId?: string;
  onCreated?: (task: Task) => void;
}) {
  const { household, profile, members } = useHousehold();

  const [nlInput, setNlInput] = useState("");
  const [title, setTitle] = useState("");
  const [assignment, setAssignment] = useState<AssignmentValue>({
    assignment_type: "unassigned",
    assigned_user_id: null,
  });
  const [areaId, setAreaId] = useState<string | null>(defaultAreaId ?? null);
  const [childId, setChildId] = useState<string | undefined>(defaultChildId);
  const [children, setChildren] = useState<Child[]>([]);
  const [showMore, setShowMore] = useState(false);
  const [description, setDescription] = useState("");
  const [note, setNote] = useState("");
  const [dueDate, setDueDate] = useState("");
  const [recurrence, setRecurrence] = useState<RecurrenceValue>(DEFAULT_RECURRENCE);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function reset() {
    setNlInput("");
    setTitle("");
    setAssignment({ assignment_type: "unassigned", assigned_user_id: null });
    setAreaId(defaultAreaId ?? null);
    setChildId(defaultChildId);
    setShowMore(false);
    setDescription("");
    setNote("");
    setDueDate("");
    setRecurrence(DEFAULT_RECURRENCE);
    setError(null);
  }

  function applyNaturalLanguage() {
    if (!nlInput.trim()) return;
    const names = members.map((m) => m.profile.first_name);
    const parsed = parseNaturalLanguageInput(nlInput, names);
    setTitle(parsed.title);
    if (parsed.assignToSelf) {
      setAssignment({ assignment_type: "person", assigned_user_id: profile.id });
    } else if (parsed.assignToName) {
      const match = members.find((m) => m.profile.first_name.toLowerCase() === parsed.assignToName?.toLowerCase());
      if (match) setAssignment({ assignment_type: "person", assigned_user_id: match.user_id });
    }
    if (parsed.recurrence) {
      setRecurrence({
        ...DEFAULT_RECURRENCE,
        enabled: true,
        frequency_type: parsed.recurrence.frequency_type,
      });
      setShowMore(true);
    }
  }

  async function loadChildren() {
    const supabase = createClient();
    setChildren(await childService.listChildren(supabase, household.id));
  }

  async function onSubmit() {
    if (!title.trim()) return;
    setSaving(true);
    setError(null);
    try {
      const supabase = createClient();
      let recurringRuleId: string | null = null;

      if (recurrence.enabled) {
        const rule = await recurringTaskService.createRule(supabase, {
          household_id: household.id,
          frequency_type: recurrence.frequency_type,
          interval: recurrence.interval,
          repeat_after_completion: recurrence.repeat_after_completion,
          rotation_enabled: recurrence.rotation_enabled,
          rotation_members: recurrence.rotation_members,
        });
        recurringRuleId = rule.id;
      }

      const task = await taskService.createTask(supabase, {
        household_id: household.id,
        title: title.trim(),
        description: description || null,
        area_id: areaId,
        assigned_user_id: assignment.assigned_user_id,
        assignment_type: assignment.assignment_type,
        related_child_id: childId ?? null,
        due_date: dueDate ? new Date(dueDate).toISOString() : null,
        note: note || null,
        recurring_rule_id: recurringRuleId,
        created_by: profile.id,
      });

      await activityService.log(supabase, {
        household_id: household.id,
        user_id: profile.id,
        action: "task_created",
        entity_type: "task",
        entity_id: task.id,
        metadata: { title: task.title },
      });

      onCreated?.(task);
      reset();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Aufgabe konnte nicht gespeichert werden.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <BottomSheet
      open={open}
      onClose={() => {
        reset();
        onClose();
      }}
      title="Neue Aufgabe"
    >
      <div className="flex flex-col gap-4">
        <div className="flex items-center gap-2 rounded-xl border border-dashed border-border bg-surface-muted px-3 py-2">
          <Sparkles size={16} className="shrink-0 text-accent" />
          <input
            value={nlInput}
            onChange={(e) => setNlInput(e.target.value)}
            onBlur={applyNaturalLanguage}
            onKeyDown={(e) => e.key === "Enter" && (e.preventDefault(), applyNaturalLanguage())}
            placeholder='z. B. "Bad diese Woche auf mich"'
            className="w-full bg-transparent text-sm outline-none placeholder:text-muted"
          />
        </div>

        <div className="flex flex-col gap-1.5">
          <Label htmlFor="title">Titel</Label>
          <Input
            id="title"
            autoFocus
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Was ist zu tun?"
          />
        </div>

        <div className="flex flex-col gap-1.5">
          <Label>Wer?</Label>
          <AssignmentSelector
            members={members}
            currentUserId={profile.id}
            value={assignment}
            onChange={setAssignment}
          />
        </div>

        <div className="flex flex-col gap-1.5">
          <Label>Bereich</Label>
          <AreaSelector householdId={household.id} value={areaId} onChange={setAreaId} />
        </div>

        <button
          type="button"
          onClick={() => {
            setShowMore((v) => !v);
            if (!children.length) loadChildren();
          }}
          className="flex items-center gap-1.5 self-start text-sm font-medium text-accent"
        >
          Weitere Optionen {showMore ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
        </button>

        {showMore && (
          <div className="flex flex-col gap-4">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="due">Fälligkeitsdatum (optional)</Label>
              <Input id="due" type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} />
            </div>

            {children.length > 0 && (
              <div className="flex flex-col gap-1.5">
                <Label>Bezieht sich auf Kind (optional)</Label>
                <div className="flex flex-wrap gap-2">
                  {children.map((c) => (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => setChildId(childId === c.id ? undefined : c.id)}
                      className={
                        childId === c.id
                          ? "rounded-full border border-accent bg-accent/10 px-3.5 py-2 text-sm text-accent"
                          : "rounded-full border border-border px-3.5 py-2 text-sm"
                      }
                    >
                      {c.name}
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div className="flex flex-col gap-1.5">
              <Label htmlFor="note">Notiz (optional)</Label>
              <Textarea id="note" rows={2} value={note} onChange={(e) => setNote(e.target.value)} />
            </div>

            <div className="flex flex-col gap-1.5">
              <Label htmlFor="description">Beschreibung (optional)</Label>
              <Textarea
                id="description"
                rows={2}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
              />
            </div>

            <RecurrenceSelector value={recurrence} onChange={setRecurrence} members={members} />
          </div>
        )}

        {error && <p className="text-sm text-danger">{error}</p>}

        <Button size="lg" disabled={!title.trim() || saving} onClick={onSubmit} className="mt-1">
          {saving ? "Wird gespeichert…" : "Speichern"}
        </Button>
      </div>
    </BottomSheet>
  );
}
