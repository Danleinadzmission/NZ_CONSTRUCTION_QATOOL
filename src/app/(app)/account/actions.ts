"use server";

import { revalidatePath } from "next/cache";
import { getCurrentUser } from "@/lib/data";
import { DAILY_SUMMARY, NOTIFICATION_TYPES } from "@/lib/notification-prefs";
import { createClient } from "@/lib/supabase/server";
import type { FormState } from "@/lib/types";
import type { NotificationKind } from "@/lib/email/notifications";

const KINDS = [...NOTIFICATION_TYPES, DAILY_SUMMARY].map((t) => t.kind);

// Saves one notification type's email and in-app switches.
export async function savePreference(kind: NotificationKind, email: boolean, inApp: boolean): Promise<FormState> {
  if (!KINDS.includes(kind)) return { error: "Unknown notification type." };
  const me = await getCurrentUser();
  const supabase = await createClient();
  const { error } = await supabase
    .from("notification_preferences")
    .upsert(
      { user_id: me.id, kind, email, in_app: inApp, updated_at: new Date().toISOString() },
      { onConflict: "user_id,kind" },
    );
  if (error) return { error: "Couldn't save that. Try again." };
  revalidatePath("/account");
  return { message: "Saved." };
}
