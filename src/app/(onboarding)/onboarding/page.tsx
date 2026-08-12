"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Check, Share2, Copy } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { useCurrentUser } from "@/hooks/useCurrentUser";
import { householdService } from "@/services/householdService";
import { areaService } from "@/services/areaService";
import { taskService } from "@/services/taskService";
import { AREA_TEMPLATES, AREA_TASK_TEMPLATES } from "@/lib/templates";
import { Button } from "@/components/ui/Button";
import { Input, Label } from "@/components/ui/Input";
import { cn } from "@/lib/utils";

type Responsibility = "me" | "shared" | "open";
type Step = "welcome" | "household" | "invite" | "rooms" | "tasks" | "responsibilities" | "done";

const STEP_ORDER: Step[] = ["welcome", "household", "invite", "rooms", "tasks", "responsibilities", "done"];

export default function OnboardingPage() {
  const router = useRouter();
  const { profile } = useCurrentUser();

  const [step, setStep] = useState<Step>("welcome");
  const [householdName, setHouseholdName] = useState("");
  const [householdId, setHouseholdId] = useState<string | null>(null);
  const [inviteUrl, setInviteUrl] = useState<string | null>(null);
  const [selectedAreas, setSelectedAreas] = useState<string[]>(["kueche", "bad"]);
  const [selectedTasks, setSelectedTasks] = useState<Record<string, string[]>>({});
  const [responsibilities, setResponsibilities] = useState<Record<string, Responsibility>>({});
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const stepIndex = STEP_ORDER.indexOf(step);
  const taskEntries = useMemo(
    () =>
      selectedAreas.flatMap((key) =>
        (selectedTasks[key] ?? []).map((title) => ({ areaKey: key, title, taskKey: `${key}:${title}` }))
      ),
    [selectedAreas, selectedTasks]
  );

  function toggleArea(key: string) {
    setSelectedAreas((prev) => (prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key]));
  }

  function toggleTask(areaKey: string, title: string) {
    setSelectedTasks((prev) => {
      const current = prev[areaKey] ?? [];
      const next = current.includes(title) ? current.filter((t) => t !== title) : [...current, title];
      return { ...prev, [areaKey]: next };
    });
  }

  async function createHouseholdAndContinue() {
    setError(null);
    setSaving(true);
    try {
      const supabase = createClient();
      const household = await householdService.createHousehold(supabase, householdName);
      setHouseholdId(household.id);
      setStep("invite");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Haushalt konnte nicht erstellt werden.");
    } finally {
      setSaving(false);
    }
  }

  async function createInvite() {
    if (!householdId) return;
    setSaving(true);
    try {
      const supabase = createClient();
      const invite = await householdService.createInvite(supabase, householdId);
      setInviteUrl(householdService.inviteShareUrl(invite.token));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Einladung konnte nicht erstellt werden.");
    } finally {
      setSaving(false);
    }
  }

  async function shareInvite() {
    if (!inviteUrl) return;
    if (navigator.share) {
      try {
        await navigator.share({ title: "FamilyHub Einladung", url: inviteUrl });
        return;
      } catch {
        // user cancelled share sheet; fall through to clipboard copy
      }
    }
    await navigator.clipboard.writeText(inviteUrl);
  }

  async function finishSetup() {
    if (!householdId || !profile) return;
    setError(null);
    setSaving(true);
    try {
      const supabase = createClient();

      const areaRows = selectedAreas.map((key, index) => {
        const template = AREA_TEMPLATES.find((a) => a.key === key)!;
        return { household_id: householdId, name: template.name, icon: template.icon, sort_order: index };
      });
      const createdAreas = areaRows.length ? await areaService.createAreas(supabase, areaRows) : [];

      for (const entry of taskEntries) {
        const area = createdAreas.find((a) => a.name === AREA_TEMPLATES.find((t) => t.key === entry.areaKey)?.name);
        const responsibility = responsibilities[entry.taskKey] ?? "open";
        await taskService.createTask(supabase, {
          household_id: householdId,
          title: entry.title,
          area_id: area?.id ?? null,
          assignment_type: responsibility === "me" ? "person" : responsibility === "shared" ? "shared" : "unassigned",
          assigned_user_id: responsibility === "me" ? profile.id : null,
          created_by: profile.id,
        });
      }

      setStep("done");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Einrichtung konnte nicht abgeschlossen werden.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="flex min-h-dvh flex-col px-6 py-10">
      <div className="mx-auto flex w-full max-w-md flex-1 flex-col">
        {step !== "welcome" && step !== "done" && (
          <div className="mb-8 flex gap-1.5">
            {STEP_ORDER.slice(1, -1).map((s, i) => (
              <div
                key={s}
                className={cn(
                  "h-1.5 flex-1 rounded-full",
                  i <= stepIndex - 1 ? "bg-accent" : "bg-surface-muted"
                )}
              />
            ))}
          </div>
        )}

        {step === "welcome" && (
          <div className="flex flex-1 flex-col items-center justify-center gap-6 text-center">
            <h1 className="text-3xl font-semibold">Willkommen bei FamilyHub</h1>
            <p className="text-lg text-muted">Gemeinsam organisieren. Weniger nachfragen.</p>
            <Button size="lg" className="mt-4 w-full" onClick={() => setStep("household")}>
              Loslegen
            </Button>
          </div>
        )}

        {step === "household" && (
          <div className="flex flex-1 flex-col justify-center gap-5">
            <h1 className="text-2xl font-semibold">Haushalt erstellen</h1>
            <p className="text-muted">Wie soll euer Haushalt heißen?</p>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="hname">Name</Label>
              <Input
                id="hname"
                placeholder="Familie Sadiki"
                value={householdName}
                onChange={(e) => setHouseholdName(e.target.value)}
              />
            </div>
            {error && <p className="text-sm text-danger">{error}</p>}
            <Button
              size="lg"
              disabled={!householdName.trim() || saving}
              onClick={createHouseholdAndContinue}
            >
              {saving ? "Wird erstellt…" : "Weiter"}
            </Button>
          </div>
        )}

        {step === "invite" && (
          <div className="flex flex-1 flex-col justify-center gap-5">
            <h1 className="text-2xl font-semibold">Partner einladen</h1>
            <p className="text-muted">
              Teile einen Link, damit sich dein Partner oder deine Partnerin dem Haushalt anschließen kann.
              Zuständigkeiten könnt ihr später gemeinsam festlegen.
            </p>
            {inviteUrl ? (
              <div className="flex flex-col gap-3">
                <div className="rounded-xl border border-border bg-surface-muted px-4 py-3 text-sm break-all">
                  {inviteUrl}
                </div>
                <Button variant="secondary" onClick={shareInvite}>
                  <Share2 size={18} /> Einladung teilen
                </Button>
              </div>
            ) : (
              <Button variant="secondary" disabled={saving} onClick={createInvite}>
                <Copy size={18} /> Einladungslink erstellen
              </Button>
            )}
            <div className="mt-4 flex flex-col gap-2">
              <Button size="lg" onClick={() => setStep("rooms")}>
                Weiter
              </Button>
              <Button variant="ghost" onClick={() => setStep("rooms")}>
                Überspringen
              </Button>
            </div>
          </div>
        )}

        {step === "rooms" && (
          <div className="flex flex-1 flex-col gap-5">
            <h1 className="text-2xl font-semibold">Räume auswählen</h1>
            <p className="text-muted">Welche Bereiche gibt es bei euch?</p>
            <div className="grid grid-cols-2 gap-2.5">
              {AREA_TEMPLATES.map((area) => {
                const active = selectedAreas.includes(area.key);
                return (
                  <button
                    key={area.key}
                    onClick={() => toggleArea(area.key)}
                    className={cn(
                      "flex items-center justify-between rounded-xl border px-4 py-3 text-left text-sm font-medium transition-colors",
                      active ? "border-accent bg-accent/10" : "border-border bg-surface"
                    )}
                  >
                    {area.name}
                    {active && <Check size={16} className="text-accent" />}
                  </button>
                );
              })}
            </div>
            <Button size="lg" className="mt-2" onClick={() => setStep("tasks")}>
              Weiter
            </Button>
          </div>
        )}

        {step === "tasks" && (
          <div className="flex flex-1 flex-col gap-5">
            <h1 className="text-2xl font-semibold">Standardaufgaben</h1>
            <p className="text-muted">Wähle Aufgaben, die regelmäßig anfallen.</p>
            <div className="flex flex-col gap-5 overflow-y-auto">
              {selectedAreas
                .filter((key) => AREA_TASK_TEMPLATES[key])
                .map((key) => {
                  const template = AREA_TEMPLATES.find((a) => a.key === key)!;
                  return (
                    <div key={key}>
                      <h2 className="mb-2 text-sm font-semibold text-muted">{template.name}</h2>
                      <div className="flex flex-wrap gap-2">
                        {AREA_TASK_TEMPLATES[key].map((title) => {
                          const active = (selectedTasks[key] ?? []).includes(title);
                          return (
                            <button
                              key={title}
                              onClick={() => toggleTask(key, title)}
                              className={cn(
                                "rounded-full border px-3.5 py-2 text-sm transition-colors",
                                active ? "border-accent bg-accent/10 text-accent" : "border-border"
                              )}
                            >
                              {title}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
            </div>
            <Button size="lg" className="mt-2" onClick={() => setStep("responsibilities")}>
              Weiter
            </Button>
          </div>
        )}

        {step === "responsibilities" && (
          <div className="flex flex-1 flex-col gap-5">
            <h1 className="text-2xl font-semibold">Zuständigkeiten</h1>
            <p className="text-muted">
              Wer übernimmt was? Aufgaben ohne Auswahl bleiben offen, bis jemand sie übernimmt.
            </p>
            <div className="flex flex-col gap-2.5 overflow-y-auto">
              {taskEntries.map((entry) => (
                <div
                  key={entry.taskKey}
                  className="flex items-center justify-between gap-3 rounded-xl border border-border px-4 py-3"
                >
                  <span className="text-sm font-medium">{entry.title}</span>
                  <div className="flex gap-1.5">
                    {(["me", "shared", "open"] as Responsibility[]).map((r) => (
                      <button
                        key={r}
                        onClick={() =>
                          setResponsibilities((prev) => ({ ...prev, [entry.taskKey]: r }))
                        }
                        className={cn(
                          "rounded-lg px-2.5 py-1.5 text-xs font-medium",
                          (responsibilities[entry.taskKey] ?? "open") === r
                            ? "bg-accent text-accent-foreground"
                            : "bg-surface-muted text-muted"
                        )}
                      >
                        {r === "me" ? "Ich" : r === "shared" ? "Gemeinsam" : "Offen"}
                      </button>
                    ))}
                  </div>
                </div>
              ))}
              {taskEntries.length === 0 && (
                <p className="text-sm text-muted">Keine Aufgaben ausgewählt.</p>
              )}
            </div>
            {error && <p className="text-sm text-danger">{error}</p>}
            <Button size="lg" className="mt-2" disabled={saving} onClick={finishSetup}>
              {saving ? "Wird eingerichtet…" : "Fertig"}
            </Button>
          </div>
        )}

        {step === "done" && (
          <div className="flex flex-1 flex-col items-center justify-center gap-6 text-center">
            <div className="flex h-16 w-16 items-center justify-center rounded-full bg-positive-bg text-positive">
              <Check size={32} />
            </div>
            <h1 className="text-2xl font-semibold">FamilyHub ist bereit</h1>
            <Button size="lg" className="w-full" onClick={() => router.replace("/home")}>
              Zum Zuhause
            </Button>
          </div>
        )}
      </div>
    </div>
  );
}
