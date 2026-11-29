import Link from "next/link";
import { HoldPointBadge, StatusPill } from "@/components/qa/badges";
import { getCurrentUser } from "@/lib/data";
import { one } from "@/lib/rows";
import { failSummary } from "@/lib/qa/status";
import { ITEM_COLUMNS } from "@/lib/qa/data";
import { createClient } from "@/lib/supabase/server";
import { formatReminderTime, isDueToday, isOverdue, nzDate } from "@/lib/time/nz";
import { formatShortDate } from "@/lib/format";
import { isDefectOverdue, locationLabel, type DefectStatus } from "@/lib/defects/rules";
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
    .select(`${ITEM_COLUMNS}, project_id, projects(name), qa_sheets!inner(name, level_zone)`)
    .or(assignedToMe)
    .is("removed_at", null)
    .is("qa_sheets.archived_at", null)
    .order("status_changed_at", { ascending: false, nullsFirst: false });

  // Defects: a subcontractor's trade's open ones; for site staff, overdue ones they logged.
  const today = nzDate(new Date());
  const { data: defectRows } = await supabase
    .from("defects")
    .select("id, number, description, level, zone, due_date, status, project_id, project_trade_id, created_by, projects(name)")
    .is("removed_at", null)
    .neq("status", "closed")
    .order("number");
  const defects = (defectRows ?? [])
    .map((d) => ({ ...d, status: d.status as DefectStatus, projectName: one(d.projects)?.name ?? "" }))
    .filter((d) =>
      tradeIds.includes(d.project_trade_id)
        ? d.status === "open"
        : d.created_by === me.id && isDefectOverdue(d, today),
    );

  const items = (data ?? []).map((item) => ({
    ...item,
    status: item.status as QaStatus,
    projectName: one(item.projects)?.name ?? "",
    sheet: one(item.qa_sheets),
  }));
  const open = items.filter((i) => i.status !== "pass" && i.status !== "na");
  const doneCount = items.length - open.length;
  const now = new Date();
  const byDue = (a: { reminder_due_at: string | null }, b: { reminder_due_at: string | null }) =>
    (a.reminder_due_at ?? "").localeCompare(b.reminder_due_at ?? "");
  const overdue = open.filter((i) => isOverdue(i, now)).sort(byDue);
  const dueToday = open.filter((i) => isDueToday(i, now)).sort(byDue);
  const shown = new Set([...overdue, ...dueToday].map((i) => i.id));
  const rest = open.filter((i) => !shown.has(i.id));
  const projects = [...new Set(rest.map((i) => i.project_id))];
  type Task = (typeof open)[number];

  const row = (item: Task, showProject: boolean) => {
    const fails = failSummary(item);
    const reminder = item.reminder_due_at
      ? isOverdue(item, now)
        ? `Overdue since ${formatReminderTime(item.reminder_due_at, now)}`
        : new Date(item.reminder_due_at) > now
          ? `Reminder ${formatReminderTime(item.reminder_due_at, now)}`
          : null
      : null;
    return (
      <li key={item.id}>
        <Link
          href={`/projects/${item.project_id}/sheets/${item.sheet_id}?item=${item.id}`}
          className="flex flex-col gap-1 px-4 py-3 hover:bg-slate-50 sm:flex-row sm:items-center sm:gap-4"
        >
          <div className="min-w-0 flex-1">
            <p className="font-medium">
              {item.title}
              {item.is_hold_point && <HoldPointBadge />}
            </p>
            <p className="text-sm text-slate-600">
              {[showProject ? item.projectName : null, item.sheet?.name, item.sheet?.level_zone].filter(Boolean).join(" · ")}
            </p>
            <p className="text-xs text-slate-500">
              {[item.assigned_trade_id && !item.assigned_user_id ? "Assigned to your trade" : null, fails, reminder]
                .filter(Boolean)
                .join(" · ")}
            </p>
          </div>
          <StatusPill status={item.status} />
        </Link>
      </li>
    );
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold">My tasks</h1>
        <p className="text-sm text-slate-600">
          {open.length + defects.length === 0 ? "Nothing waiting on you." : `${open.length + defects.length} open`}
          {doneCount > 0 && ` · ${doneCount} done`}
        </p>
      </div>

      {overdue.length > 0 && (
        <section aria-labelledby="overdue-heading">
          <h2 id="overdue-heading" className="mb-2 font-semibold text-red-800">
            Overdue <span className="text-sm font-normal">({overdue.length})</span>
          </h2>
          <ul className="divide-y divide-slate-100 overflow-hidden rounded-2xl bg-white shadow-sm ring-2 ring-red-200">
            {overdue.map((item) => row(item, true))}
          </ul>
        </section>
      )}

      {dueToday.length > 0 && (
        <section aria-labelledby="due-today-heading">
          <h2 id="due-today-heading" className="mb-2 font-semibold text-amber-900">
            Due today <span className="text-sm font-normal">({dueToday.length})</span>
          </h2>
          <ul className="divide-y divide-slate-100 overflow-hidden rounded-2xl bg-white shadow-sm ring-2 ring-amber-200">
            {dueToday.map((item) => row(item, true))}
          </ul>
        </section>
      )}

      {defects.length > 0 && (
        <section aria-labelledby="defects-heading">
          <h2 id="defects-heading" className="mb-2 font-semibold">
            Defects <span className="text-sm font-normal">({defects.length})</span>
          </h2>
          <ul className="divide-y divide-slate-100 overflow-hidden rounded-2xl bg-white shadow-sm ring-1 ring-slate-200">
            {defects.map((d) => (
              <li key={d.id}>
                <Link
                  href={`/projects/${d.project_id}/defects?view=all&defect=${d.id}`}
                  className="flex flex-col gap-1 px-4 py-3 hover:bg-slate-50 sm:flex-row sm:items-center sm:gap-4"
                >
                  <div className="min-w-0 flex-1">
                    <p className="font-medium">
                      <span className="text-slate-500">#{d.number}</span> {d.description}
                    </p>
                    <p className="text-sm text-slate-600">{[d.projectName, locationLabel(d)].filter(Boolean).join(" · ")}</p>
                  </div>
                  {d.due_date && (
                    <span className={`text-sm ${isDefectOverdue(d, today) ? "font-semibold text-red-800" : "text-slate-600"}`}>
                      {isDefectOverdue(d, today) ? "Overdue, was due" : "Due"} {formatShortDate(d.due_date)}
                    </span>
                  )}
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      {projects.map((projectId) => {
        const projectItems = rest.filter((i) => i.project_id === projectId);
        return (
          <section key={projectId}>
            <h2 className="mb-2 font-semibold">{projectItems[0].projectName}</h2>
            <ul className="divide-y divide-slate-100 overflow-hidden rounded-2xl bg-white shadow-sm ring-1 ring-slate-200">
              {projectItems.map((item) => row(item, false))}
            </ul>
          </section>
        );
      })}
    </div>
  );
}
