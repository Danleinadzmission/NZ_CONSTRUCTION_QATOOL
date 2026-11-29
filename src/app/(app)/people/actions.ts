"use server";

import { revalidatePath } from "next/cache";
import { normaliseEmail } from "@/lib/invite-status";
import { cancelInvite, createInvite, resendInvite } from "@/lib/invites";
import { createClient } from "@/lib/supabase/server";
import type { CompanyRole, FormState } from "@/lib/types";

const ROLES: CompanyRole[] = ["admin", "moderator", "member"];

// Turns a database error into a plain message. Our own rules (P0001) already have one.
function failure(error: { code?: string; message: string }): FormState {
  if (error.code === "P0001") return { error: error.message };
  return { error: "Only company admins can do that." };
}

export async function inviteToCompany(companyId: string, _prev: FormState, formData: FormData): Promise<FormState> {
  const email = normaliseEmail(String(formData.get("email") ?? ""));
  if (!email) return { error: "Enter a valid email." };
  const role = ROLES.find((r) => r === formData.get("role")) ?? "member";
  const result = await createInvite({
    email,
    companyId,
    companyRole: role,
    canAuthor: formData.get("can_author") === "on",
  });
  revalidatePath("/people");
  return result;
}

export async function changeCompanyRole(memberId: string, role: string): Promise<FormState> {
  const newRole = ROLES.find((r) => r === role);
  if (!newRole) return { error: "Choose a role." };
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("company_members")
    .update({ role: newRole })
    .eq("id", memberId)
    .select("id");
  if (error) return failure(error);
  if (!data?.length) return { error: "Only company admins can change roles." };
  revalidatePath("/people");
  return { message: "Role updated." };
}

export async function setAuthoringRights(memberId: string, canAuthor: boolean): Promise<FormState> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("company_members")
    .update({ can_author: canAuthor })
    .eq("id", memberId)
    .select("id");
  if (error) return failure(error);
  if (!data?.length) return { error: "Only company admins can change authoring rights." };
  revalidatePath("/people");
  return { message: canAuthor ? "Authoring rights on." : "Authoring rights off." };
}

export async function removeCompanyMember(memberId: string): Promise<FormState> {
  const supabase = await createClient();
  const { data, error } = await supabase.from("company_members").delete().eq("id", memberId).select("id");
  if (error) return failure(error);
  if (!data?.length) return { error: "Only company admins can remove people." };
  revalidatePath("/people");
  return { message: "Removed." };
}

export async function resendCompanyInvite(inviteId: string): Promise<FormState> {
  const result = await resendInvite(inviteId);
  revalidatePath("/people");
  return result;
}

export async function cancelCompanyInvite(inviteId: string): Promise<FormState> {
  const result = await cancelInvite(inviteId);
  revalidatePath("/people");
  return result;
}
