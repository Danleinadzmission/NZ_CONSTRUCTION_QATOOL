"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import type { FormState } from "@/lib/types";

function refresh(projectId: string) {
  revalidatePath(`/projects/${projectId}`, "layout");
}

function failure(error: { code?: string; message: string }, fallback: string): FormState {
  if (error.code === "P0001") return { error: error.message };
  return { error: fallback };
}

// Tags (or re-tags) photos with a trade. null clears it.
export async function setPhotoTrade(projectId: string, photoIds: string[], tradeId: string | null): Promise<FormState> {
  if (photoIds.length === 0) return {};
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("qa_photos")
    .update({ project_trade_id: tradeId })
    .in("id", photoIds)
    .select("id");
  if (error) return failure(error, "You can't change the trade on this photo.");
  if (!data?.length) return { error: "You can't change the trade on this photo." };
  refresh(projectId);
  return { message: tradeId ? "Trade saved." : "Trade cleared." };
}

// Sets the item's own trade (offered after tagging a photo, if the item has none).
export async function setItemTrade(projectId: string, itemId: string, tradeId: string | null): Promise<FormState> {
  const supabase = await createClient();
  const { data, error } = await supabase.from("qa_items").update({ trade_id: tradeId }).eq("id", itemId).select("id");
  if (error) return failure(error, "Only managers and site staff can set an item's trade.");
  if (!data?.length) return { error: "Only managers and site staff can set an item's trade." };
  refresh(projectId);
  return { message: "Item trade saved." };
}

// Managers only. The photo stays in the record; it's hidden and the reason is logged.
export async function removePhoto(projectId: string, photoId: string, reason: string): Promise<FormState> {
  if (!reason.trim()) return { error: "Give a reason for removing the photo." };
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("qa_photos")
    .update({ removed_at: new Date().toISOString(), removed_reason: reason.trim() })
    .eq("id", photoId)
    .select("id");
  if (error) return failure(error, "Only admins and construction managers can remove photos.");
  if (!data?.length) return { error: "Only admins and construction managers can remove photos." };
  refresh(projectId);
  return { message: "Photo removed." };
}
