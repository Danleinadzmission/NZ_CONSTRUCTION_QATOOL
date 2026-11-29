"use server";

import { redirect } from "next/navigation";
import type { InviteDetails } from "@/lib/invites";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import type { FormState } from "@/lib/types";

function text(formData: FormData, key: string): string {
  const value = formData.get(key);
  return typeof value === "string" ? value.trim() : "";
}

// Where to go once the invite is accepted.
function destination(projectId: string | null) {
  return projectId ? `/projects/${projectId}` : "/projects";
}

// New person: create their account, log them in, then accept.
export async function acceptAsNewUser(token: string, _prev: FormState, formData: FormData): Promise<FormState> {
  const fullName = text(formData, "full_name");
  const mobile = text(formData, "mobile");
  const password = formData.get("password");
  if (!fullName) return { error: "Enter your full name." };
  if (typeof password !== "string" || password.length < 8) {
    return { error: "Use a password with at least 8 characters." };
  }

  const supabase = await createClient();
  const { data } = await supabase.rpc("get_invite_details", { invite_token: token }).maybeSingle();
  const invite = data as InviteDetails | null;
  if (!invite) return { error: "This invite doesn't exist." };
  if (invite.status !== "pending") return { error: "This invite has already been used or was cancelled." };
  if (invite.is_expired) return { error: "This invite has expired. Ask for a new one." };
  if (invite.account_exists) return { error: "There's already an account for this email. Log in to accept." };

  // The invite link proves they own the email address, so it's marked confirmed.
  const admin = createAdminClient();
  const { error: createError } = await admin.auth.admin.createUser({
    email: invite.email,
    password,
    email_confirm: true,
    user_metadata: { full_name: fullName, mobile },
  });
  if (createError) return { error: `Couldn't create your account: ${createError.message}` };

  const { error: loginError } = await supabase.auth.signInWithPassword({ email: invite.email, password });
  if (loginError) return { error: "Your account was created. Log in to finish accepting." };

  const { error } = await supabase.rpc("accept_invite", { invite_token: token });
  if (error) return { error: error.message };

  redirect(destination(invite.project_id));
}

// Already has an account and is logged in as the invited email.
export async function acceptAsExistingUser(token: string): Promise<FormState> {
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) redirect(`/login?next=/invite/${token}`);

  const { data, error } = await supabase.rpc("accept_invite", { invite_token: token }).maybeSingle();
  if (error) return { error: error.message };
  const accepted = data as { project_id: string | null } | null;

  redirect(destination(accepted?.project_id ?? null));
}

export async function logOutAndReturn(token: string) {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect(`/invite/${token}`);
}
