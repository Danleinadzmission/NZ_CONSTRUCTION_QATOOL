"use server";

import { normaliseEmail } from "@/lib/invite-status";
import { createInvite } from "@/lib/invites";
import type { CompanyRole, FormState } from "@/lib/types";

const ROLES: CompanyRole[] = ["admin", "moderator", "member"];

// Sends one company invite per filled-in row.
export async function inviteTeam(companyId: string, _prev: FormState, formData: FormData): Promise<FormState> {
  const emails = formData.getAll("email").map((v) => (typeof v === "string" ? v : ""));
  const roles = formData.getAll("role");
  const authors = formData.getAll("can_author_row").map(String);

  const results: string[] = [];
  const errors: string[] = [];
  for (let i = 0; i < emails.length; i++) {
    if (!emails[i].trim()) continue;
    const email = normaliseEmail(emails[i]);
    if (!email) {
      errors.push(`"${emails[i]}" isn't a valid email.`);
      continue;
    }
    const role = ROLES.find((r) => r === roles[i]) ?? "member";
    const result = await createInvite({ email, companyId, companyRole: role, canAuthor: authors.includes(String(i)) });
    if (result.error) errors.push(`${email}: ${result.error}`);
    else results.push(email);
  }

  if (results.length === 0 && errors.length === 0) return { error: "Add at least one email." };
  if (errors.length > 0) return { error: [results.length ? `Sent to ${results.join(", ")}.` : "", ...errors].join(" ").trim() };
  return { message: `Invites sent to ${results.join(", ")}. You can add more, or go to your projects.` };
}
