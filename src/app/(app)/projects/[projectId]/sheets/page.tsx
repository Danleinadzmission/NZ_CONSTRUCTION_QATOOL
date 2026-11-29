import Link from "next/link";
import { FailBadge, ProgressBar } from "@/components/qa/badges";
import { getCurrentUser, getProject } from "@/lib/data";
import { formatNzDate } from "@/lib/format";
import { getQaRole } from "@/lib/qa/data";
import { getSheetFormOptions } from "@/lib/qa/options";
import { rollUp } from "@/lib/qa/progress";
import { SHEET_STATUS_FILTERS, type SheetFilters as Filters, filterSheets, parseSheetStatus, shortName } from "@/lib/qa/sheet-filters";
import { one } from "@/lib/rows";
import { createClient } from "@/lib/supabase/server";
import { FilterBar } from "@/components/FilterBar";
import { saveMySheetsChoice } from "./actions";
import { SheetMenu } from "./SheetMenu";

export const metadata = { title: "QA sheets" };

export default async function SheetsPage({ params, searchParams }: PageProps<"/projects/[projectId]/sheets">) {
  const { projectId } = await params;
  const query = await searchParams;
  const pick = (key: string) => (typeof query[key] === "string" && query[key] ? (query[key] as string) : null);

  const supabase = await createClient();
  const me = await getCurrentUser();
  const [role, options, project, { data: sheets }, { data: items }, { data: profile }] = await Promise.all([
    getQaRole(projectId),
    getSheetFormOptions(projectId),
    getProject(projectId),
    supabase
      .from("qa_sheets")
      .select(
        "id, name, level_zone, project_trade_id, assigned_to, created_by, created_at, archived_at, creator:profiles!qa_sheets_created_by_fkey(full_name, email), archiver:profiles!qa_sheets_archived_by_fkey(full_name, email)",
      )
      .eq("project_id", projectId)
      .order("created_at"),
    supabase.from("qa_items").select("id, sheet_id, status, status_changed_at, first_failed_at").eq("project_id", projectId).is("removed_at", null),
    supabase.from("profiles").select("qa_sheets_mine_only").eq("id", me.id).single(),
  ]);
  const { data: isAdmin } = await supabase.rpc("is_company_admin", { target_company_id: project?.company_id });

  // "My sheets": the URL wins (a shared or bookmarked link); otherwise the person's saved choice.
  const mineParam = pick("mine");
  const filters: Filters = {
    status: parseSheetStatus(pick("status")),
    trade: pick("trade"),
    level: pick("level"),
    person: pick("person"),
    mine: mineParam === "1" ? true : mineParam === "0" ? false : profile?.qa_sheets_mine_only === true,
    q: pick("q") ?? "",
  };

  const isStaff = role === "manager" || role === "staff";
  const rows = (sheets ?? []).map((sheet) => {
    const sheetItems = (items ?? []).filter((i) => i.sheet_id === sheet.id);
    const creator = one(sheet.creator);
    const archiver = one(sheet.archiver);
    return {
      ...sheet,
      progress: rollUp(sheetItems),
      itemCount: sheetItems.length,
      tradeLabel: options.trades.find((t) => t.value === sheet.project_trade_id)?.label ?? null,
      personName: options.people.find((p) => p.value === sheet.assigned_to)?.label ?? null,
      creatorName: creator?.full_name || creator?.email || null,
      archiverName: archiver?.full_name || archiver?.email || null,
      canRemove: Boolean(isAdmin) || (isStaff && sheet.created_by === me.id),
    };
  });

  // Progress (decides whether Delete is offered; the database checks again).
  const removable = rows.filter((r) => r.canRemove).map((r) => r.id);
  const progressed = new Set<string>();
  if (removable.length) {
    for (const i of items ?? []) {
      if (removable.includes(i.sheet_id) && (i.status !== "not_started" || i.status_changed_at || i.first_failed_at)) progressed.add(i.sheet_id);
    }
    const itemSheet = new Map((items ?? []).map((i) => [i.id, i.sheet_id]));
    const [{ data: photos }, { data: comments }, { data: defects }] = await Promise.all([
      supabase.from("qa_photos").select("sheet_id").in("sheet_id", removable),
      supabase.from("qa_comments").select("item_id, qa_items!inner(sheet_id)").in("qa_items.sheet_id", removable),
      supabase.from("defects").select("qa_sheet_id, qa_item_id").eq("project_id", projectId).not("qa_sheet_id", "is", null),
    ]);
    for (const p of photos ?? []) progressed.add(p.sheet_id);
    for (const c of comments ?? []) progressed.add(itemSheet.get(c.item_id) ?? one(c.qa_items)?.sheet_id ?? "");
    for (const d of defects ?? []) if (d.qa_sheet_id) progressed.add(d.qa_sheet_id);
  }

  const levels = [...new Set(rows.map((r) => r.level_zone).filter((l): l is string => Boolean(l)))].sort();
  const shown = filterSheets(rows, filters, me.id);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-xl font-semibold">QA sheets</h2>
        {role === "manager" && (
          <Link href={`/projects/${projectId}/sheets/new`} className="rounded-lg bg-teal-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-teal-800">
            New sheet
          </Link>
        )}
      </div>

      <FilterBar
        values={filters}
        defaultStatus="active"
        statusOptions={SHEET_STATUS_FILTERS}
        trades={options.trades}
        levels={levels}
        people={options.people}
        toggleLabel="My sheets"
        searchLabel="Search sheets"
        searchPlaceholder="Search sheet, trade, company, level or person"
        rememberToggle={saveMySheetsChoice}
      />

      <p className="text-sm text-slate-600" role="status">
        {shown.length} {shown.length === 1 ? "sheet" : "sheets"}
      </p>

      {shown.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-600">
          {rows.length === 0 ? "No QA sheets yet." : "No sheets match these filters."}
        </p>
      ) : (
        <ul className="grid gap-3 lg:grid-cols-2">
          {shown.map((row) => (
            <li key={row.id} className="relative" aria-label={row.name}>
              <Link
                href={`/projects/${projectId}/sheets/${row.id}`}
                className="block h-full space-y-3 rounded-2xl bg-white p-4 pr-14 shadow-sm ring-1 ring-slate-200 hover:ring-teal-600"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="font-semibold">{row.name}</p>
                    <p className="text-sm text-slate-600">
                      {[row.level_zone, row.tradeLabel].filter(Boolean).join(" · ") || "No level or trade"}
                    </p>
                  </div>
                  <FailBadge count={row.progress.fails} />
                </div>
                <ProgressBar progress={row.progress} />
                <p className="text-xs text-slate-500">
                  Created by {shortName(row.creatorName)} · {row.personName ? `Assigned to ${row.personName}` : "Not assigned"} · {row.progress.inProgress} in progress
                </p>
                {row.archived_at && (
                  <p className="text-xs font-medium text-amber-800">
                    Archived {formatNzDate(new Date(row.archived_at))}
                    {row.archiverName ? ` by ${row.archiverName}` : ""}
                  </p>
                )}
              </Link>
              {row.canRemove && (
                <div className="absolute right-2 top-2">
                  <SheetMenu
                    projectId={projectId}
                    sheet={{ id: row.id, name: row.name, itemCount: row.itemCount, hasProgress: progressed.has(row.id), archived: Boolean(row.archived_at) }}
                  />
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
