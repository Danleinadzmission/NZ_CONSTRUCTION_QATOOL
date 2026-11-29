import Link from "next/link";
import { HoldPointBadge, StatusPill } from "@/components/qa/badges";
import { getCurrentUser } from "@/lib/data";
import { formatNzDate } from "@/lib/format";
import { one } from "@/lib/rows";
import { failSummary } from "@/lib/qa/status";
import { ITEM_COLUMNS } from "@/lib/qa/data";
import { createClient } from "@/lib/supabase/server";
import type { QaStatus } from "@/lib/types";

export const metadata = { title: "My tasks" };

// Items assigned to me (or to my trade, for subcontractors) across all my projects.
export default async function MyTasksPage() {
  const me = await getCurrentUser();
  const supabase = await createClient();

  const { data: myTrades } = await supabase
    .from("project_members")
    .select("project_trade_id")
    .eq("user_id", me.id)
    .not("project_trade_id", "is", null);
  const tradeIds = (myTrades ?? []).map((t) => t.project_trade_id as string);
  const assignedToMe = tradeIds.length
    ? `assigned_user_id.eq.${me.id},assigned_trade_id.in.(${tradeIds.join(",")})`
    : `assigned_user_id.eq.${me.id}`;

  const { data } = await supabase
    .from("qa_items")
    .select(`${ITEM_COLUMNS}, project_id, projects(name), qa_sheets(name, level_zone)`)
    .or(assignedToMe)
    .is("removed_at", null)
    .order("status_changed_at", { ascending: false, nullsFirst: false });

  const items = (data ?? []).map((item) => ({
    ...item,
    status: item.status as QaStatus,
    projectName: one(item.projects)?.name ?? "",
    sheet: one(item.qa_sheets),
  }));
  const open = items.filter((i) => i.status !== "pass" && i.status !== "na");
  const doneCount = items.length - open.length;
  const projects = [...new Set(open.map((i) => i.project_id))];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold">My tasks</h1>
        <p className="text-sm text-slate-600">
          {open.length === 0 ? "Nothing waiting on you." : `${open.length} open`}
          {doneCount > 0 && ` · ${doneCount} done`}
        </p>
      </div>

      {projects.map((projectId) => {
        const projectItems = open.filter((i) => i.project_id === projectId);
        return (
          <section key={projectId}>
            <h2 className="mb-2 font-semibold">{projectItems[0].projectName}</h2>
            <ul className="divide-y divide-slate-100 overflow-hidden rounded-2xl bg-white shadow-sm ring-1 ring-slate-200">
              {projectItems.map((item) => {
                const fails = failSummary(item);
                return (
                  <li key={item.id}>
                    <Link
                      href={`/projects/${projectId}/sheets/${item.sheet_id}?item=${item.id}`}
                      className="flex flex-col gap-1 px-4 py-3 hover:bg-slate-50 sm:flex-row sm:items-center sm:gap-4"
                    >
                      <div className="min-w-0 flex-1">
                        <p className="font-medium">
                          {item.title}
                          {item.is_hold_point && <HoldPointBadge />}
                        </p>
                        <p className="text-sm text-slate-600">
                          {[item.sheet?.name, item.sheet?.level_zone].filter(Boolean).join(" · ")}
                        </p>
                        <p className="text-xs text-slate-500">
                          {[
                            item.assigned_trade_id && !item.assigned_user_id ? "Assigned to your trade" : null,
                            fails,
                            item.reminder_date ? `Reminder ${formatNzDate(item.reminder_date)}` : null,
                          ]
                            .filter(Boolean)
                            .join(" · ")}
                        </p>
                      </div>
                      <StatusPill status={item.status} />
                    </Link>
                  </li>
                );
              })}
            </ul>
          </section>
        );
      })}
    </div>
  );
}
