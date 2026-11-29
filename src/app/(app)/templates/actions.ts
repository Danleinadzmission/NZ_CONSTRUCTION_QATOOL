"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import type { FormState } from "@/lib/types";

export type BuilderItem = { title: string; requirement: string; source: string; is_hold_point: boolean };
export type BuilderSection = { title: string; items: BuilderItem[] };

export async function createTemplate(companyId: string, _prev: FormState, formData: FormData): Promise<FormState> {
  const name = String(formData.get("name") ?? "").trim();
  const description = String(formData.get("description") ?? "").trim();
  if (!name) return { error: "Give the template a name." };

  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  const { data, error } = await supabase
    .from("templates")
    .insert({ company_id: companyId, name, description: description || null, created_by: auth.user?.id })
    .select("id")
    .single();
  if (error) {
    return { error: error.code === "42501" ? "Only people with authoring rights can create templates." : error.message };
  }
  redirect(`/templates/${data.id}`);
}

// Checks the builder's content, then saves it all in one go (save_template in the database).
export async function saveTemplate(
  templateId: string,
  name: string,
  description: string,
  sections: BuilderSection[],
): Promise<FormState> {
  if (!name.trim()) return { error: "Give the template a name." };
  const cleaned = sections.map((section) => ({
    title: section.title.trim(),
    items: section.items.map((item) => ({ ...item, title: item.title.trim() })),
  }));
  if (cleaned.some((s) => !s.title)) return { error: "Every section needs a title." };
  if (cleaned.some((s) => s.items.some((i) => !i.title))) return { error: "Every item needs a title." };

  const supabase = await createClient();
  const { error } = await supabase.rpc("save_template", {
    target_template_id: templateId,
    template_name: name.trim(),
    template_description: description,
    sections: cleaned,
  });
  if (error) return { error: error.message };
  revalidatePath("/templates");
  revalidatePath(`/templates/${templateId}`);
  return { message: "Saved." };
}

// For this stage authors publish directly. Moderator approval comes later.
export async function setTemplatePublished(templateId: string, published: boolean): Promise<FormState> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("templates")
    .update({ status: published ? "approved" : "draft", published_at: published ? new Date().toISOString() : null })
    .eq("id", templateId)
    .select("id");
  if (error || !data?.length) return { error: "Only people with authoring rights can publish templates." };
  revalidatePath("/templates");
  revalidatePath(`/templates/${templateId}`);
  return { message: published ? "Published. It can now be used on projects." : "Moved back to draft." };
}

export async function deleteTemplate(templateId: string): Promise<FormState> {
  const supabase = await createClient();
  const { data, error } = await supabase.from("templates").delete().eq("id", templateId).select("id");
  if (error || !data?.length) return { error: "Only people with authoring rights can delete templates." };
  revalidatePath("/templates");
  redirect("/templates");
}
