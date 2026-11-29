"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { readTradeFields } from "@/lib/trade-form";
import type { FormState } from "@/lib/types";

export async function createTradeCompany(companyId: string, _prev: FormState, formData: FormData): Promise<FormState> {
  const { fields, error } = readTradeFields(formData);
  if (!fields) return { error };
  const supabase = await createClient();
  const { error: dbError } = await supabase.from("trade_companies").insert({ company_id: companyId, ...fields });
  if (dbError) return { error: dbError.code === "42501" ? "Only company admins can add to the directory." : dbError.message };
  revalidatePath("/trades");
  redirect("/trades");
}

export async function updateTradeCompany(id: string, _prev: FormState, formData: FormData): Promise<FormState> {
  const { fields, error } = readTradeFields(formData);
  if (!fields) return { error };
  const supabase = await createClient();
  const { data, error: dbError } = await supabase.from("trade_companies").update(fields).eq("id", id).select("id");
  if (dbError) return { error: dbError.message };
  if (!data?.length) return { error: "Only company admins can edit the directory." };
  revalidatePath("/trades");
  redirect("/trades");
}

export async function setTradeArchived(id: string, archived: boolean): Promise<FormState> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("trade_companies")
    .update({ archived_at: archived ? new Date().toISOString() : null })
    .eq("id", id)
    .select("id");
  if (error || !data?.length) return { error: "Only company admins can archive." };
  revalidatePath("/trades");
  return { message: archived ? "Archived." : "Restored." };
}
