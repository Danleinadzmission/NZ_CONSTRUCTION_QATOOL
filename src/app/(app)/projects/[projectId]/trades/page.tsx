import { notFound } from "next/navigation";
import { ActionButton } from "@/components/actions";
import { getMyMemberships, getProject, getProjectAccess } from "@/lib/data";
import { one } from "@/lib/rows";
import { createClient } from "@/lib/supabase/server";
import type { AppAccess, TradeCompany } from "@/lib/types";
import { inviteTradeToApp, removeProjectTrade } from "./actions";
import { AddTradeForms, EditTradeForm } from "./TradeForms";

export const metadata = { title: "Trades" };

type Row = {
  id: string;
  scope_note: string | null;
  app_access: AppAccess;
  company: TradeCompany | null;
  access: string; // what to show under "App access"
  canInvite: boolean;
};

export default async function ProjectTradesPage({ params }: PageProps<"/projects/[projectId]/trades">) {
  const { projectId } = await params;
  const project = await getProject(projectId);
  if (!project) notFound();
  const [{ isManager }, memberships] = await Promise.all([getProjectAccess(projectId), getMyMemberships()]);
  const isAdmin = memberships.some((m) => m.companyId === project.company_id && m.role === "admin");
  const supabase = await createClient();

  // RLS: staff see the whole list, a subcontractor sees only their own entry.
  const [{ data: trades }, { data: members }, { data: invites }, { data: directory }] = await Promise.all([
    supabase
      .from("project_trades")
      .select("id, scope_note, app_access, trade_companies(id, trade, company_name, contact_name, email, mobile, extra_emails, notes, archived_at)")
      .eq("project_id", projectId)
      .order("created_at"),
    supabase
      .from("project_members")
      .select("project_trade_id, profiles(full_name, email)")
      .eq("project_id", projectId)
      .not("project_trade_id", "is", null),
    isManager
      ? supabase.from("invites").select("project_trade_id").eq("project_id", projectId).eq("status", "pending")
      : Promise.resolve({ data: [] as { project_trade_id: string | null }[] }),
    isManager
      ? supabase
          .from("trade_companies")
          .select("id, trade, company_name, contact_name")
          .eq("company_id", project.company_id)
          .is("archived_at", null)
          .order("trade")
      : Promise.resolve({ data: [] as { id: string; trade: string; company_name: string; contact_name: string | null }[] }),
  ]);

  const rows: Row[] = (trades ?? [])
    .map((trade) => {
      const company = one(trade.trade_companies) as TradeCompany | null;
      const member = (members ?? []).find((m) => m.project_trade_id === trade.id);
      const invited = (invites ?? []).some((i) => i.project_trade_id === trade.id);
      const person = one(member?.profiles);
      const access = member
        ? `On the app (${person?.full_name || person?.email})`
        : invited
          ? "Invited"
          : trade.app_access === "app"
            ? "App"
            : "Email only";
      return {
        id: trade.id,
        scope_note: trade.scope_note,
        app_access: trade.app_access as AppAccess,
        company,
        access,
        canInvite: isManager && !member && !invited,
      };
    })
    .sort((a, b) => (a.company?.trade ?? "").localeCompare(b.company?.trade ?? ""));

  return (
    <div className="space-y-6">
      {isManager && (
        <AddTradeForms projectId={projectId} companyId={project.company_id} directory={directory ?? []} isAdmin={isAdmin} />
      )}

      {rows.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-600">
          No trades on this project yet.
        </p>
      ) : (
        <>
          {/* Laptop: table */}
          <div className="hidden overflow-x-auto rounded-2xl bg-white shadow-sm ring-1 ring-slate-200 lg:block">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                <tr>
                  {["Trade", "Company", "Contact", "Email", "Mobile", "Scope", "App access", ""].map((h) => (
                    <th key={h} className="px-4 py-3 font-medium">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 align-top">
                {rows.map((row) => (
                  <tr key={row.id}>
                    <td className="px-4 py-3 font-medium">{row.company?.trade}</td>
                    <td className="px-4 py-3">{row.company?.company_name}</td>
                    <td className="px-4 py-3">{row.company?.contact_name || "—"}</td>
                    <td className="px-4 py-3">
                      {row.company?.email || "—"}
                      {row.company && row.company.extra_emails.length > 0 && (
                        <span className="block text-xs text-slate-500">+ {row.company.extra_emails.join(", ")}</span>
                      )}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">{row.company?.mobile || "—"}</td>
                    <td className="px-4 py-3">{row.scope_note || "—"}</td>
                    <td className="px-4 py-3">{row.access}</td>
                    <td className="px-4 py-3">{isManager && <RowActions projectId={projectId} row={row} />}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Phone and tablet: cards */}
          <ul className="space-y-3 lg:hidden">
            {rows.map((row) => (
              <li key={row.id} className="rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200">
                <p className="text-xs font-medium uppercase tracking-wide text-teal-800">{row.company?.trade}</p>
                <p className="font-semibold">{row.company?.company_name}</p>
                {row.scope_note && <p className="text-sm text-slate-700">Scope: {row.scope_note}</p>}
                <dl className="mt-2 space-y-0.5 text-sm text-slate-700">
                  {row.company?.contact_name && <dd>{row.company.contact_name}</dd>}
                  {row.company?.email && <dd className="truncate">{row.company.email}</dd>}
                  {row.company?.mobile && <dd>{row.company.mobile}</dd>}
                  <dd className="text-slate-500">{row.access}</dd>
                </dl>
                {isManager && (
                  <div className="mt-3">
                    <RowActions projectId={projectId} row={row} />
                  </div>
                )}
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}

function RowActions({ projectId, row }: { projectId: string; row: Row }) {
  return (
    <div className="flex flex-wrap items-start gap-2">
      {row.canInvite && (
        <ActionButton label="Invite to app" pendingLabel="Sending…" action={inviteTradeToApp.bind(null, projectId, row.id)} />
      )}
      <EditTradeForm projectId={projectId} tradeId={row.id} scopeNote={row.scope_note} appAccess={row.app_access} />
      <ActionButton
        label="Remove"
        tone="danger"
        confirm={`Remove ${row.company?.company_name} from this project? It stays in the directory.`}
        action={removeProjectTrade.bind(null, projectId, row.id)}
      />
    </div>
  );
}
