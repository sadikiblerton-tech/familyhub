"use client";

import { useEffect, useState } from "react";
import { Camera, Repeat, Trash2 } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { taskService } from "@/services/taskService";
import { activityService } from "@/services/activityService";
import { useHousehold } from "@/contexts/HouseholdContext";
import { BottomSheet } from "@/components/ui/BottomSheet";
import { Button } from "@/components/ui/Button";
import { Textarea } from "@/components/ui/Input";
import { MemberAvatar } from "@/components/MemberAvatar";
import { relativeDay, fullName } from "@/lib/utils";
import type { Task, TaskAttachment, TaskComment } from "@/lib/types/database";

export function TaskDetailSheet({
  task,
  onClose,
  onChanged,
}: {
  task: Task | null;
  onClose: () => void;
  onChanged: (task: Task) => void;
}) {
  const { household, profile, members } = useHousehold();
  const [comments, setComments] = useState<TaskComment[]>([]);
  const [newComment, setNewComment] = useState("");
  const [attachments, setAttachments] = useState<TaskAttachment[]>([]);
  const [photoUrls, setPhotoUrls] = useState<Record<string, string>>({});
  const [handoffTarget, setHandoffTarget] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);

  useEffect(() => {
    if (!task) return;
    const supabase = createClient();
    taskService.listComments(supabase, task.id).then(setComments);
    taskService.listAttachments(supabase, task.id).then(async (rows) => {
      setAttachments(rows);
      const urls: Record<string, string> = {};
      for (const row of rows) {
        const { data } = await supabase.storage.from("task-photos").createSignedUrl(row.storage_path, 3600);
        if (data) urls[row.id] = data.signedUrl;
      }
      setPhotoUrls(urls);
    });
  }, [task]);

  if (!task) return null;

  const assignee = members.find((m) => m.user_id === task.assigned_user_id)?.profile ?? null;
  const creator = members.find((m) => m.user_id === task.created_by)?.profile ?? null;
  const isDone = task.status !== "open";
  const canDelete = task.created_by === profile.id || members.some((m) => m.user_id === profile.id && m.role === "admin");

  async function complete() {
    const supabase = createClient();
    const updated = await taskService.completeTask(supabase, task!.id, profile.id);
    await activityService.log(supabase, {
      household_id: household.id,
      user_id: profile.id,
      action: "task_completed",
      entity_type: "task",
      entity_id: task!.id,
      metadata: { title: task!.title },
    });
    onChanged(updated);
  }

  async function skip() {
    const supabase = createClient();
    const updated = await taskService.skipTask(supabase, task!.id, profile.id);
    onChanged(updated);
  }

  async function undo() {
    const supabase = createClient();
    const updated = await taskService.undoCompletion(supabase, task!.id);
    onChanged(updated);
  }

  async function takeOver() {
    const supabase = createClient();
    const updated = await taskService.takeOver(supabase, task!.id, profile.id);
    await activityService.log(supabase, {
      household_id: household.id,
      user_id: profile.id,
      action: "task_taken_over",
      entity_type: "task",
      entity_id: task!.id,
      metadata: { title: task!.title },
    });
    onChanged(updated);
  }

  async function handOff() {
    if (!handoffTarget) return;
    const supabase = createClient();
    await taskService.handOff(supabase, {
      taskId: task!.id,
      householdId: household.id,
      fromUserId: profile.id,
      toUserId: handoffTarget,
      requiresConfirmation: true,
    });
    setHandoffTarget(null);
  }

  async function addComment() {
    if (!newComment.trim()) return;
    const supabase = createClient();
    const comment = await taskService.addComment(supabase, task!.id, profile.id, newComment.trim());
    setComments((prev) => [...prev, comment]);
    setNewComment("");
  }

  async function uploadPhoto(file: File) {
    setUploading(true);
    try {
      const supabase = createClient();
      const path = `${household.id}/${task!.id}/${Date.now()}-${file.name}`;
      const { error } = await supabase.storage.from("task-photos").upload(path, file, {
        contentType: file.type,
      });
      if (error) throw error;
      const attachment = await taskService.addAttachment(supabase, task!.id, path, profile.id);
      setAttachments((prev) => [...prev, attachment]);
      const { data } = await supabase.storage.from("task-photos").createSignedUrl(path, 3600);
      if (data) setPhotoUrls((prev) => ({ ...prev, [attachment.id]: data.signedUrl }));
    } finally {
      setUploading(false);
    }
  }

  async function remove() {
    const supabase = createClient();
    await taskService.deleteTask(supabase, task!.id);
    onClose();
  }

  return (
    <BottomSheet open={!!task} onClose={onClose} title={task.title}>
      <div className="flex flex-col gap-5">
        <div className="flex flex-wrap items-center gap-2 text-sm text-muted">
          {task.due_date && <span>fällig {relativeDay(task.due_date)}</span>}
          {task.recurring_rule_id && (
            <span className="flex items-center gap-1">
              <Repeat size={14} /> wiederkehrend
            </span>
          )}
          {creator && <span>erstellt von {creator.first_name}</span>}
        </div>

        {task.description && <p className="text-sm">{task.description}</p>}
        {task.note && (
          <div className="rounded-xl bg-surface-muted px-3.5 py-2.5 text-sm">
            <span className="font-medium">Notiz: </span>
            {task.note}
          </div>
        )}

        <div className="flex items-center justify-between rounded-xl border border-border px-4 py-3">
          <div className="flex items-center gap-2.5">
            {task.assignment_type === "person" && <MemberAvatar profile={assignee} size="sm" />}
            <span className="text-sm font-medium">
              {task.assignment_type === "person"
                ? assignee
                  ? fullName(assignee.first_name, assignee.last_name)
                  : "—"
                : task.assignment_type === "shared"
                ? "Gemeinsam"
                : "Niemand zuständig"}
            </span>
          </div>
          {task.assignment_type === "unassigned" && !isDone && (
            <Button size="md" onClick={takeOver}>
              Ich übernehme
            </Button>
          )}
        </div>

        {task.assignment_type === "person" && task.assigned_user_id === profile.id && !isDone && (
          <div className="flex flex-col gap-2">
            <p className="text-sm font-medium">Weitergeben an</p>
            <div className="flex flex-wrap gap-2">
              {members
                .filter((m) => m.user_id !== profile.id)
                .map((m) => (
                  <button
                    key={m.user_id}
                    onClick={() => setHandoffTarget(m.user_id)}
                    className={
                      handoffTarget === m.user_id
                        ? "rounded-full border border-accent bg-accent/10 px-3.5 py-2 text-sm text-accent"
                        : "rounded-full border border-border px-3.5 py-2 text-sm"
                    }
                  >
                    {m.profile.first_name}
                  </button>
                ))}
            </div>
            {handoffTarget && (
              <Button size="md" variant="secondary" onClick={handOff} className="self-start">
                Weitergabe anfragen
              </Button>
            )}
          </div>
        )}

        <div className="flex flex-col gap-2">
          <p className="text-sm font-medium">Fotos</p>
          <div className="flex flex-wrap gap-2">
            {attachments.map((a) => (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                key={a.id}
                src={photoUrls[a.id]}
                alt=""
                className="h-20 w-20 rounded-lg object-cover"
              />
            ))}
            <label className="flex h-20 w-20 cursor-pointer items-center justify-center rounded-lg border border-dashed border-border text-muted">
              <Camera size={20} />
              <input
                type="file"
                accept="image/*"
                className="hidden"
                disabled={uploading}
                onChange={(e) => e.target.files?.[0] && uploadPhoto(e.target.files[0])}
              />
            </label>
          </div>
        </div>

        <div className="flex flex-col gap-2">
          <p className="text-sm font-medium">Kommentare</p>
          <div className="flex flex-col gap-2.5">
            {comments.map((c) => {
              const author = members.find((m) => m.user_id === c.user_id)?.profile;
              return (
                <div key={c.id} className="flex items-start gap-2.5">
                  <MemberAvatar profile={author ?? null} size="sm" />
                  <div>
                    <p className="text-sm">{c.content}</p>
                    <p className="text-xs text-muted">{author?.first_name}</p>
                  </div>
                </div>
              );
            })}
          </div>
          <div className="flex items-end gap-2">
            <Textarea
              rows={1}
              value={newComment}
              onChange={(e) => setNewComment(e.target.value)}
              placeholder="Kommentar hinzufügen…"
            />
            <Button size="md" onClick={addComment} disabled={!newComment.trim()}>
              Senden
            </Button>
          </div>
        </div>

        <div className="flex gap-2">
          {!isDone ? (
            <>
              <Button size="lg" onClick={complete} className="flex-1">
                Erledigt
              </Button>
              {task.recurring_rule_id && (
                <Button size="lg" variant="secondary" onClick={skip}>
                  Überspringen
                </Button>
              )}
            </>
          ) : (
            <Button size="lg" variant="secondary" onClick={undo} className="flex-1">
              Rückgängig
            </Button>
          )}
          {canDelete && (
            <Button size="icon" variant="danger" onClick={remove} aria-label="Löschen">
              <Trash2 size={18} />
            </Button>
          )}
        </div>
      </div>
    </BottomSheet>
  );
}
