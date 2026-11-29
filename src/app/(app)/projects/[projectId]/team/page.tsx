import { notFound } from "next/navigation";
import { ActionButton, SelectAction } from "@/components/actions";
import { getCurrentUser, getProject, getProjectAccess } from "@/lib/data";
import { PROJECT_ROLE_LABELS, formatNzDate, tradeLabel } from "@/lib/format";
import { INVITE_STATUS_LABELS, inviteDisplayStatus } from "@/lib/invite-status";
import { one } from "@/lib/rows";
import { createClient } from "@/lib/supabase/server";
import type { ProjectRole } from "@/lib/types";
import { cancelProjectInvite, changeProjectRole, removeProjectMember, resendProjectInvite } from "./actions";
import { AddMembersForm, InviteToProjectForm } from "./TeamForms";

export const metadata = { title: "Team" };

type TradeRow = { id: string; scope_note: string | null; trade_companies: unknown };

const ROLE_OPTIONS = (Object.keys(PROJECT_ROLE_LABELS) as ProjectRole[]).map((role) => ({
  value: role,
  label: PROJECT_ROLE_LABELS[role],
}));

export default async function TeamPage({ params }: PageProps<"/projects/[projectId]/team">) {
  const { projectId } = await params;
  const project = await getProject(projectId);
  if (!project) notFound();
  const [{ isManager }, me] = await Promise.all([getProjectAccess(projectId), getCurrentUser()]);
  const supabase = await createClient();

  // RLS limits what each person sees: guests only get themselves and site staff.
  const { data: members } = await supabase
    .from("project_members")
    .select("id, user_id, role, project_trade_id, profiles(full_name, email)")
    .eq("project_id", projectId)
    .order("created_at");

  const [companyPeople, invites, trades] = isManager
    ? await Promise.all([
        supabase.from("company_members").select("user_id, profiles(full_name, email)").eq("company_id", project.company_id),
        supabase
          .from("invites")
          .select("id, email, status, expires_at, project_role, project_trade_id")
          .eq("project_id", projectId)
          .eq("status", "pending")
          .order("created_at"),
        supabase
          .from("project_trades")
          .select("id, scope_note, trade_companies(trade, company_name)")
          .eq("project_id", projectId)
          .order("created_at"),
      ])
    : [{ data: [] }, { data: [] }, { data: [] }];

  const tradeOptions = ((trades.data ?? []) as TradeRow[]).map((t) => {
    const company = one(t.trade_companies as { trade: string; company_name: string } | null);
    return { value: t.id, label: company ? tradeLabel(company.trade, company.company_name, t.scope_note) : "Trade" };
  });
  const tradeName = (id: string | null) => tradeOptions.find((t) => t.value === id)?.label;

  const onProject = new Set((members ?? []).map((m) => m.user_id));
  const available = (companyPeople.data ?? [])
    .filter((p) => !onProject.has(p.user_id))
    .map((p) => {
      const person = one(p.profiles);
      return { id: p.user_id, name: person?.full_name || person?.email || "", email: person?.email ?? "" };
    })
    .sort((a, b) => a.name.localeCompare(b.name));

  return (
    <div className="space-y-8">
      <section>
        <h2 className="mb-3 font-semibold">Project team</h2>
        <ul className="divide-y divide-slate-200 overflow-hidden rounded-2xl bg-white shadow-sm ring-1 ring-slate-200">
          {(members ?? []).map((member) => {
            const person = one(member.profiles);
            const trade = tradeName(member.project_trade_id);
            return (
              <li key={member.id} className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center">
                <div className="min-w-0 flex-1">
                  <p className="font-medium">
                    {person?.full_name || person?.email}
                    {member.user_id === me.id && <span className="ml-2 text-xs text-slate-500">(you)</span>}
                  </p>
                  <p className="truncate text-sm text-slate-600">
                    {person?.email}
                    {trade ? ` · ${trade}` : ""}
                  </p>
                </div>
                {isManager ? (
                  <div className="flex flex-wrap items-start gap-3">
                    <SelectAction
                      label="Project role"
                      value={member.role}
                      options={ROLE_OPTIONS}
                      action={changeProjectRole.bind(null, projectId, member.id)}
                    />
                    <ActionButton
                      label="Remove"
                      tone="danger"
                      confirm={`Remove ${person?.full_name || person?.email} from ${project.name}?`}
                      action={removeProjectMember.bind(null, projectId, member.id)}
                    />
                  </div>
                ) : (
                  <span className="text-sm text-slate-700">{PROJECT_ROLE_LABELS[member.role as ProjectRole]}</span>
                )}
              </li>
            );
          })}
          {(invites.data ?? []).map((invite) => {
            const status = inviteDisplayStatus(invite);
            const trade = tradeName(invite.project_trade_id);
            return (
              <li key={invite.id} className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center">
                <div className="min-w-0 flex-1">
                  <p className="truncate font-medium">{invite.email}</p>
                  <p className="text-sm text-slate-600">
                    {PROJECT_ROLE_LABELS[invite.project_role as ProjectRole]}
                    {trade ? ` · ${trade}` : ""} · {status === "expired" ? "expired" : "expires"}{" "}
                    {formatNzDate(invite.expires_at)}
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
                  <ActionButton label="Resend" pendingLabel="Sending…" action={resendProjectInvite.bind(null, projectId, invite.id)} />
                  <ActionButton
                    label="Cancel invite"
                    tone="danger"
                    confirm={`Cancel the invite to ${invite.email}?`}
                    action={cancelProjectInvite.bind(null, projectId, invite.id)}
                  />
                </div>
              </li>
            );
          })}
          {(members ?? []).length === 0 && (invites.data ?? []).length === 0 && (
            <li className="p-4 text-sm text-slate-500">No one on this project yet.</li>
          )}
        </ul>
      </section>

      {isManager && (
        <>
          <section className="rounded-2xl bg-white p-5 shadow-sm ring-1 ring-slate-200">
            <h2 className="font-semibold">Add people from your company</h2>
            <p className="mb-3 text-sm text-slate-600">They&apos;re added straight away and get an email.</p>
            <AddMembersForm projectId={projectId} people={available} roleOptions={ROLE_OPTIONS} />
          </section>

          <section className="rounded-2xl bg-white p-5 shadow-sm ring-1 ring-slate-200">
            <h2 className="font-semibold">Invite someone new</h2>
            <p className="mb-3 text-sm text-slate-600">
              For people outside your company, like subcontractors, engineers or the client. They only see this project.
            </p>
            <InviteToProjectForm
              projectId={projectId}
              companyId={project.company_id}
              roleOptions={ROLE_OPTIONS}
              tradeOptions={tradeOptions}
            />
          </section>
        </>
      )}
    </div>
  );
}
