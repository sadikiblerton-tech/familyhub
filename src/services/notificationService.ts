import type { DB } from "./types";
import { ServiceError } from "./types";
import type { NotificationPreferences } from "@/lib/types/database";

// Push notifications require VAPID keys + a service-worker push handler,
// which need real infra (a push server) beyond this repo's scope. The
// preference rows and the subscribe/unsubscribe plumbing are wired up so a
// push provider can be dropped in later without touching the UI.
export const notificationService = {
  async getPreferences(db: DB, userId: string): Promise<NotificationPreferences> {
    const { data, error } = await db
      .from("notification_preferences")
      .select("*")
      .eq("user_id", userId)
      .maybeSingle();
    if (error) throw new ServiceError("Einstellungen konnten nicht geladen werden.", error);
    return (
      data ?? {
        user_id: userId,
        task_assigned: true,
        task_handed_off: true,
        task_due: true,
        member_joined: true,
        push_subscription: null,
        updated_at: new Date().toISOString(),
      }
    );
  },

  async updatePreferences(db: DB, userId: string, patch: Partial<NotificationPreferences>) {
    const { data, error } = await db
      .from("notification_preferences")
      .upsert({ user_id: userId, ...patch, updated_at: new Date().toISOString() })
      .select()
      .single();
    if (error) throw new ServiceError("Einstellungen konnten nicht gespeichert werden.", error);
    return data;
  },

  isPushSupported() {
    return typeof window !== "undefined" && "serviceWorker" in navigator && "PushManager" in window;
  },

  async requestPermission(): Promise<NotificationPermission | "unsupported"> {
    if (typeof window === "undefined" || !("Notification" in window)) return "unsupported";
    return Notification.requestPermission();
  },
};
