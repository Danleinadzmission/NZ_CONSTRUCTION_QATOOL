"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import type { FormState } from "@/lib/types";

export async function markAllRead(): Promise<FormState> {
  const supabase = await createClient();
  const { error } = await supabase
    .from("notifications")
    .update({ read_at: new Date().toISOString() })
    .is("read_at", null);
  if (error) return { error: "Couldn't mark them read. Try again." };
  revalidatePath("/", "layout");
  return { message: "All marked read." };
}
