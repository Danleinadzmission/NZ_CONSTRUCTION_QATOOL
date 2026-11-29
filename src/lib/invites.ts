import "server-only";
import { sendEmail } from "./email";
import { inviteEmail } from "./email/templates";
import { tradeLabel } from "./format";
import { createClient } from "./supabase/server";
import type { CompanyRole, FormState, ProjectRole } from "./types";

type NewInvite = {
  email: string;
  companyId: string;
  // Company invite
  companyRole?: CompanyRole;
  canAuthor?: boolean;
  // Project invite
  projectId?: string;
  projectRole?: ProjectRole;
  projectTradeId?: string | null;
};

function siteUrl() {
  return process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000";
}

// Creates an invite and emails it. The insert runs as the logged-in person,
// so RLS decides whether they're allowed to invite.
export async function createInvite(invite: NewInvite): Promise<FormState> {
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return { error: "Log in again to send invites." };

  // Friendlier messages for people who are already in.
  const { data: existing } = await supabase
    .from("profiles")
    .select("id, company_members!inner(company_id)")
    .eq("email", invite.email)
    .eq("company_members.company_id", invite.companyId)
    .maybeSingle();
  if (existing) {
    return invite.projectId
      ? { error: "They're already in your company. Add them from the list above instead." }
      : { error: "They're already in your company." };
  }

  const { data, error } = await supabase
    .from("invites")
    .insert({
      email: invite.email,
      company_id: invite.companyId,
      company_role: invite.projectId ? null : (invite.companyRole ?? "member"),
      can_author: invite.projectId ? false : Boolean(invite.canAuthor),
      project_id: invite.projectId ?? null,
      project_role: invite.projectId ? (invite.projectRole ?? "viewer") : null,
      project_trade_id: invite.projectId ? (invite.projectTradeId ?? null) : null,
      invited_by: auth.user.id,
    })
    .select("token")
    .single();

  if (error) {
    if (error.code === "23505") return { error: "There's already an open invite for that email. Resend it instead." };
    if (error.code === "42501") return { error: "You don't have permission to send this invite." };
    return { error: `Couldn't create the invite: ${error.message}` };
  }

  return sendInviteEmail(data.token, `Invite sent to ${invite.email}.`);
}

// Sets a new 7-day expiry and emails the invite again.
export async function resendInvite(inviteId: string): Promise<FormState> {
  const supabase = await createClient();
  const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();
  const { data, error } = await supabase
    .from("invites")
    .update({ expires_at: expiresAt, last_sent_at: new Date().toISOString() })
    .eq("id", inviteId)
    .eq("status", "pending")
    .select("token, email")
    .maybeSingle();
  if (error || !data) return { error: "Couldn't resend that invite." };
  return sendInviteEmail(data.token, `Invite resent to ${data.email}.`);
}

export async function cancelInvite(inviteId: string): Promise<FormState> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("invites")
    .update({ status: "cancelled" })
    .eq("id", inviteId)
    .eq("status", "pending")
    .select("id")
    .maybeSingle();
  if (error || !data) return { error: "Couldn't cancel that invite." };
  return { message: "Invite cancelled." };
}

async function sendInviteEmail(token: string, successMessage: string): Promise<FormState> {
  const supabase = await createClient();
  const { data } = await supabase.rpc("get_invite_details", { invite_token: token }).single();
  if (!data) return { error: "The invite was saved, but we couldn't load it to email." };
  const details = data as InviteDetails;

  const email = inviteEmail({
    inviterName: details.invited_by_name ?? "Someone",
    companyName: details.company_name,
    projectName: details.project_name,
    companyRole: details.company_role,
    projectRole: details.project_role,
    trade: details.trade ? tradeLabel(details.trade, details.trade_company_name ?? "", details.scope_note) : null,
    link: `${siteUrl()}/invite/${token}`,
    expiresAt: details.expires_at,
  });

  try {
    await sendEmail({ to: details.email, ...email });
  } catch {
    return { error: "The invite was saved, but the email didn't send. Try Resend." };
  }
  return { message: successMessage };
}

// What get_invite_details() returns (see the stage 2 migration).
export type InviteDetails = {
  email: string;
  status: "pending" | "accepted" | "cancelled";
  is_expired: boolean;
  expires_at: string;
  company_name: string;
  project_id: string | null;
  project_name: string | null;
  company_role: CompanyRole | null;
  can_author: boolean;
  project_role: ProjectRole | null;
  trade: string | null;
  trade_company_name: string | null;
  scope_note: string | null;
  invited_by_name: string | null;
  account_exists: boolean;
};
