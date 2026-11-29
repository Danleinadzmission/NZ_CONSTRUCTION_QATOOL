import { redirect } from "next/navigation";
import { ActionButton, SelectAction, ToggleAction } from "@/components/actions";
import { getAdminCompanies, getCurrentUser } from "@/lib/data";
import { COMPANY_ROLE_LABELS, PROJECT_ROLE_LABELS, formatNzDate } from "@/lib/format";
import { INVITE_STATUS_LABELS, inviteDisplayStatus } from "@/lib/invite-status";
import { one } from "@/lib/rows";
import { createClient } from "@/lib/supabase/server";
import type { CompanyRole, ProjectRole } from "@/lib/types";
import {
  cancelCompanyInvite,
  changeCompanyRole,
  removeCompanyMember,
  resendCompanyInvite,
  setAuthoringRights,
} from "./actions";
import { InviteToCompanyForm } from "./InviteToCompanyForm";

export const metadata = { title: "People and roles" };

const ROLE_OPTIONS = (["admin", "moderator", "member"] as const).map((role) => ({
  value: role,
  label: COMPANY_ROLE_LABELS[role],
}));


export default async function PeoplePage() {
  const [company] = await getAdminCompanies();
  if (!company) redirect("/projects"); // admins only
  const me = await getCurrentUser();
  const supabase = await createClient();

  const [members, invites, guests] = await Promise.all([
    supabase
      .from("company_members")
      .select("id, user_id, role, can_author, profiles(full_name, email)")
      .eq("company_id", company.companyId)
      .order("created_at"),
    supabase
      .from("invites")
      .select("id, email, status, expires_at, company_role, can_author")
      .eq("company_id", company.companyId)
      .is("project_id", null)
      .eq("status", "pending")
      .order("created_at"),
    supabase
      .from("project_members")
      .select("id, role, profiles(full_name, email), projects!inner(name, company_id)")
      .eq("projects.company_id", company.companyId)
      .in("role", ["subcontractor", "viewer"]),
  ]);

  return (
    <div className="space-y-8">
      <div>
        <p className="text-sm text-slate-500">{company.companyName}</p>
        <h1 className="text-2xl font-semibold">People and roles</h1>
      </div>

      <section className="rounded-2xl bg-white p-5 shadow-sm ring-1 ring-slate-200">
        <h2 className="mb-3 font-semibold">Invite to company</h2>
        <InviteToCompanyForm companyId={company.companyId} />
      </section>

      <section>
        <h2 className="mb-3 font-semibold">Team</h2>
        <ul className="divide-y divide-slate-200 overflow-hidden rounded-2xl bg-white shadow-sm ring-1 ring-slate-200">
          {(members.data ?? []).map((member) => {
            const person = one(member.profiles);
            const isMe = member.user_id === me.id;
            return (
              <li key={member.id} className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center">
                <div className="min-w-0 flex-1">
                  <p className="font-medium">
                    {person?.full_name || person?.email}
                    {isMe && <span className="ml-2 text-xs text-slate-500">(you)</span>}
                  </p>
                  <p className="truncate text-sm text-slate-600">{person?.email}</p>
                </div>
                <span className="w-fit rounded-full bg-teal-50 px-2 py-0.5 text-xs text-teal-800">Active</span>
                <div className="flex flex-wrap items-start gap-3">
                  <SelectAction
                    label="Company role"
                    value={member.role}
                    options={ROLE_OPTIONS}
                    action={changeCompanyRole.bind(null, member.id)}
                  />
                  <ToggleAction
                    label="Authoring rights"
                    checked={member.can_author}
                    action={setAuthoringRights.bind(null, member.id)}
                  />
                  {!isMe && (
                    <ActionButton
                      label="Remove"
                      tone="danger"
                      confirm={`Remove ${person?.full_name || person?.email} from the company and all its projects?`}
                      action={removeCompanyMember.bind(null, member.id)}
                    />
                  )}
                </div>
              </li>
            );
          })}
          {(invites.data ?? []).map((invite) => {
            const status = inviteDisplayStatus(invite);
            return (
              <li key={invite.id} className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center">
                <div className="min-w-0 flex-1">
                  <p className="truncate font-medium">{invite.email}</p>
                  <p className="text-sm text-slate-600">
                    {COMPANY_ROLE_LABELS[invite.company_role as CompanyRole]}
                    {invite.can_author ? " · authoring rights" : ""} ·{" "}
                    {status === "expired" ? "expired" : "expires"} {formatNzDate(invite.expires_at)}
                  </p>
                </div>
                <span
                  className={`w-fit rounded-full px-2 py-0.5 text-xs ${
                    status === "expired" ? "bg-amber-50 text-amber-900" : "bg-slate-100 text-slate-700"
                  }`}
                >
                  {INVITE_STATUS_LABELS[status]}
                </span>
                <div className="flex flex-wrap gap-3">
                  <ActionButton label="Resend" pendingLabel="Sending…" action={resendCompanyInvite.bind(null, invite.id)} />
                  <ActionButton
                    label="Cancel invite"
                    tone="danger"
                    confirm={`Cancel the invite to ${invite.email}?`}
                    action={cancelCompanyInvite.bind(null, invite.id)}
                  />
                </div>
              </li>
            );
          })}
        </ul>
      </section>

      <section>
        <h2 className="mb-1 font-semibold">Project guests</h2>
        <p className="mb-3 text-sm text-slate-600">
          Subcontractors and viewers invited to a single project. Manage them on the project&apos;s Team tab.
        </p>
        {(guests.data ?? []).length === 0 ? (
          <p className="text-sm text-slate-500">No guests yet.</p>
        ) : (
          <ul className="divide-y divide-slate-200 overflow-hidden rounded-2xl bg-white shadow-sm ring-1 ring-slate-200">
            {(guests.data ?? []).map((guest) => {
              const person = one(guest.profiles);
              const project = one(guest.projects);
              return (
                <li key={guest.id} className="flex flex-col gap-1 p-4 sm:flex-row sm:items-center sm:gap-4">
                  <div className="min-w-0 flex-1">
                    <p className="font-medium">{person?.full_name || person?.email}</p>
                    <p className="truncate text-sm text-slate-600">{person?.email}</p>
                  </div>
                  <p className="text-sm text-slate-700">
                    {PROJECT_ROLE_LABELS[guest.role as ProjectRole]} · {project?.name}
                  </p>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}
