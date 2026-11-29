import "server-only";
import { createClient } from "./supabase/server";
import type { NotificationKind } from "./email/notifications";

// In-app notifications. RLS returns only the person's own, about items they can see.

export type AppNotification = {
  id: string;
  kind: NotificationKind;
  title: string;
  body: string | null;
  project_id: string | null;
  sheet_id: string | null;
  item_id: string | null;
  read_at: string | null;
  created_at: string;
};

export async function getUnreadCount(): Promise<number> {
  const supabase = await createClient();
  const { count } = await supabase
    .from("notifications")
    .select("id", { count: "exact", head: true })
    .is("read_at", null);
  return count ?? 0;
}

export async function getNotifications(limit = 100): Promise<AppNotification[]> {
  const supabase = await createClient();
  const { data } = await supabase
    .from("notifications")
    .select("id, kind, title, body, project_id, sheet_id, item_id, read_at, created_at")
    .order("created_at", { ascending: false })
    .limit(limit);
  return (data ?? []) as AppNotification[];
}

// Where a notification goes: the sheet with the item open.
export function notificationHref(n: Pick<AppNotification, "project_id" | "sheet_id" | "item_id">): string {
  if (n.project_id && n.sheet_id && n.item_id) return `/projects/${n.project_id}/sheets/${n.sheet_id}?item=${n.item_id}`;
  if (n.project_id) return `/projects/${n.project_id}`;
  return "/notifications";
}
