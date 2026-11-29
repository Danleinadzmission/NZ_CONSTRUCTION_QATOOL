"use server";

import { revalidatePath } from "next/cache";
import { getCurrentUser } from "@/lib/data";
import { sendEmail } from "@/lib/email";
import { addedToProjectEmail } from "@/lib/email/templates";
import { normaliseEmail } from "@/lib/invite-status";
import { cancelInvite, createInvite, resendInvite } from "@/lib/invites";
import { one } from "@/lib/rows";
import { createClient } from "@/lib/supabase/server";
import type { FormState, ProjectRole } from "@/lib/types";

const ROLES: ProjectRole[] = ["construction_manager", "site_manager", "hs_manager", "subcontractor", "viewer"];

function readRole(value: FormDataEntryValue | string | null): ProjectRole | null {
  return ROLES.find((r) => r === value) ?? null;
}

function refresh(projectId: string) {
  revalidatePath(`/projects/${projectId}/team`);
  revalidatePath(`/projects/${projectId}/trades`);
}

// Adds existing company members straight to the project and emails each of them.
export async function addMembers(projectId: string, _prev: FormState, formData: FormData): Promise<FormState> {
  const userIds = formData.getAll("user_id").map(String).filter(Boolean);
  const role = readRole(formData.get("role"));
  if (userIds.length === 0) return { error: "Choose at least one person." };
  if (!role) return { error: "Choose a project role." };

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("project_members")
    .insert(userIds.map((userId) => ({ project_id: projectId, user_id: userId, role })))
    .select("user_id, profiles(full_name, email), projects(name, companies(name))");

  if (error) {
    if (error.code === "23505") return { error: "Someone you picked is already on this project." };
    if (error.code === "42501") return { error: "Only admins and construction managers can add people, and only people in your company." };
    return { error: error.message };
  }

  // The add has already worked. Email failures are reported but don't undo it.
  const me = await getCurrentUser();
  let emailFailures = 0;
  for (const row of data ?? []) {
    const person = one(row.profiles);
    const project = one(row.projects);
    if (!person?.email || !project) continue;
    const email = addedToProjectEmail({
      adderName: me.fullName || me.email,
      projectName: project.name,
      companyName: one(project.companies)?.name ?? "",
      projectRole: role,
      link: `${process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000"}/projects/${projectId}`,
    });
    try {
      await sendEmail({ to: person.email, ...email });
    } catch {
      emailFailures++;
    }
  }

  refresh(projectId);
  const count = data?.length ?? 0;
  const added = `Added ${count} ${count === 1 ? "person" : "people"}.`;
  return emailFailures
    ? { error: `${added} ${emailFailures} notification email(s) didn't send.` }
    : { message: `${added} They've been emailed.` };
}

export async function changeProjectRole(projectId: string, memberId: string, role: string): Promise<FormState> {
  const newRole = readRole(role);
  if (!newRole) return { error: "Choose a role." };
  const supabase = await createClient();
  const { data, error } = await supabase.from("project_members").update({ role: newRole }).eq("id", memberId).select("id");
  if (error) return { error: error.message };
  if (!data?.length) return { error: "Only admins and construction managers can change roles." };
  refresh(projectId);
  return { message: "Role updated." };
}

export async function removeProjectMember(projectId: string, memberId: string): Promise<FormState> {
  const supabase = await createClient();
  const { data, error } = await supabase.from("project_members").delete().eq("id", memberId).select("id");
  if (error) return { error: error.message };
  if (!data?.length) return { error: "Only admins and construction managers can remove people." };
  refresh(projectId);
  return { message: "Removed from project." };
}

export async function inviteToProject(
  projectId: string,
  companyId: string,
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const email = normaliseEmail(String(formData.get("email") ?? ""));
  if (!email) return { error: "Enter a valid email." };
  const role = readRole(formData.get("role"));
  if (!role) return { error: "Choose a project role." };
  const tradeId = String(formData.get("project_trade_id") ?? "");

  const result = await createInvite({
    email,
    companyId,
    projectId,
    projectRole: role,
    projectTradeId: role === "subcontractor" && tradeId ? tradeId : null,
  });
  refresh(projectId);
  return result;
}

export async function resendProjectInvite(projectId: string, inviteId: string): Promise<FormState> {
  const result = await resendInvite(inviteId);
  refresh(projectId);
  return result;
}

export async function cancelProjectInvite(projectId: string, inviteId: string): Promise<FormState> {
  const result = await cancelInvite(inviteId);
  refresh(projectId);
  return result;
}
