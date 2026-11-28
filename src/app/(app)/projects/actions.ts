"use server";

import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import type { FormState } from "@/lib/types";

function text(formData: FormData, key: string): string | null {
  const value = formData.get(key);
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed === "" ? null : trimmed;
}

export async function createProject(_prev: FormState, formData: FormData): Promise<FormState> {
  const companyId = text(formData, "company_id");
  const name = text(formData, "name");
  const startDate = text(formData, "start_date");
  const targetCompletion = text(formData, "target_completion");

  if (!companyId || !name) return { error: "Give the project a name." };
  if (startDate && targetCompletion && targetCompletion < startDate) {
    return { error: "Target completion can't be before the start date." };
  }

  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) redirect("/login");

  // RLS only lets company admins insert, so this fails safely for anyone else.
  const { data, error } = await supabase
    .from("projects")
    .insert({
      company_id: companyId,
      name,
      site_address: text(formData, "site_address"),
      client: text(formData, "client"),
      consent_number: text(formData, "consent_number"),
      council: text(formData, "council"),
      start_date: startDate,
      target_completion: targetCompletion,
      created_by: auth.user.id,
    })
    .select("id")
    .single();

  if (error) {
    if (error.code === "42501") return { error: "Only company admins can create projects." };
    return { error: `Couldn't create the project: ${error.message}` };
  }

  redirect(`/projects/${data.id}`);
}
