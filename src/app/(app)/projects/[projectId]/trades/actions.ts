"use server";

import { revalidatePath } from "next/cache";
import { createInvite } from "@/lib/invites";
import { one } from "@/lib/rows";
import { createClient } from "@/lib/supabase/server";
import { readTradeFields } from "@/lib/trade-form";
import type { FormState } from "@/lib/types";

function refresh(projectId: string) {
  revalidatePath(`/projects/${projectId}/trades`);
  revalidatePath(`/projects/${projectId}/team`);
  revalidatePath("/trades");
}

function scope(formData: FormData): string | null {
  const value = formData.get("scope_note");
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

function failure(error: { code?: string; message: string }): FormState {
  if (error.code === "P0001") return { error: error.message };
  if (error.code === "42501") return { error: "Only admins and construction managers can change the trade list." };
  return { error: error.message };
}

// Adds a company from the directory to the project.
export async function addProjectTrade(projectId: string, _prev: FormState, formData: FormData): Promise<FormState> {
  const tradeCompanyId = String(formData.get("trade_company_id") ?? "");
  if (!tradeCompanyId) return { error: "Choose a company from the directory." };
  const supabase = await createClient();
  const { error } = await supabase
    .from("project_trades")
    .insert({ project_id: projectId, trade_company_id: tradeCompanyId, scope_note: scope(formData) });
  if (error) return failure(error);
  refresh(projectId);
  return { message: "Trade added." };
}

// Admins only: adds a new company to the directory and to this project in one go.
export async function addNewTradeToProject(
  projectId: string,
  companyId: string,
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const { fields, error } = readTradeFields(formData);
  if (!fields) return { error };
  const supabase = await createClient();
  const { data, error: directoryError } = await supabase
    .from("trade_companies")
    .insert({ company_id: companyId, ...fields })
    .select("id")
    .single();
  if (directoryError) {
    return { error: directoryError.code === "42501" ? "Only company admins can add new companies." : directoryError.message };
  }
  const { error: tradeError } = await supabase
    .from("project_trades")
    .insert({ project_id: projectId, trade_company_id: data.id, scope_note: scope(formData) });
  if (tradeError) return failure(tradeError);
  refresh(projectId);
  return { message: `${fields.company_name} added to the project and the directory.` };
}

export async function updateProjectTrade(projectId: string, tradeId: string, _prev: FormState, formData: FormData): Promise<FormState> {
  const appAccess = formData.get("app_access") === "app" ? "app" : "email_only";
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("project_trades")
    .update({ scope_note: scope(formData), app_access: appAccess })
    .eq("id", tradeId)
    .select("id");
  if (error) return failure(error);
  if (!data?.length) return { error: "Only admins and construction managers can change the trade list." };
  refresh(projectId);
  return { message: "Saved." };
}

export async function removeProjectTrade(projectId: string, tradeId: string): Promise<FormState> {
  const supabase = await createClient();
  const { data, error } = await supabase.from("project_trades").delete().eq("id", tradeId).select("id");
  if (error) return failure(error);
  if (!data?.length) return { error: "Only admins and construction managers can change the trade list." };
  refresh(projectId);
  return { message: "Removed." };
}

// Invites the trade's main contact as a subcontractor guest, linked to this entry.
export async function inviteTradeToApp(projectId: string, tradeId: string): Promise<FormState> {
  const supabase = await createClient();
  const { data: trade } = await supabase
    .from("project_trades")
    .select("id, trade_companies(email), projects(company_id)")
    .eq("id", tradeId)
    .maybeSingle();
  const contactEmail = one(trade?.trade_companies)?.email;
  const companyId = one(trade?.projects)?.company_id;
  if (!trade || !companyId) return { error: "Trade not found." };
  if (!contactEmail) return { error: "Add a contact email for this company in the directory first." };

  const result = await createInvite({
    email: contactEmail,
    companyId,
    projectId,
    projectRole: "subcontractor",
    projectTradeId: tradeId,
  });
  if (!result.error) {
    await supabase.from("project_trades").update({ app_access: "app" }).eq("id", tradeId);
  }
  refresh(projectId);
  return result;
}
