import { FilterBar } from "@/components/FilterBar";
import { getCurrentUser } from "@/lib/data";
import { getAssigneeOptions, getProjectItems } from "@/lib/qa/data";
import { OPEN_STATUS_FILTERS, type OpenFilters, filterOpenItems, groupBySheet, parseOpenStatus } from "@/lib/qa/open-items";
import { getSheetFormOptions } from "@/lib/qa/options";
import { failSummary } from "@/lib/qa/status";
import { createClient } from "@/lib/supabase/server";
import { isOverdue } from "@/lib/time/nz";
import { type Group, OpenItemGroups } from "./OpenItemGroups";

export const metadata = { title: "Open items" };

// Open items: what needs action on the project (Fail, In progress, overdue, hold
// points not done), grouped by sheet. Archived sheets are left out (getProjectItems).
export default async function OpenItemsPage({ params, searchParams }: PageProps<"/projects/[projectId]/items">) {
  const { projectId } = await params;
  const query = await searchParams;
  const pick = (key: string) => (typeof query[key] === "string" && query[key] ? (query[key] as string) : null);
  const filters: OpenFilters = {
    status: parseOpenStatus(pick("status")),
    trade: pick("trade"),
    level: pick("level"),
    person: pick("person"),
    mine: pick("mine") === "1",
    q: pick("q") ?? "",
  };

  const supabase = await createClient();
  const [items, options, assignees, me, { data: myTrade }] = await Promise.all([
    getProjectItems(projectId),
    getSheetFormOptions(projectId),
    getAssigneeOptions(projectId),
    getCurrentUser(),
    supabase.rpc("my_project_trade_id", { target_project_id: projectId }),
  ]);
  const now = new Date();

  const tradeName = (id: string | null) => (id ? options.trades.find((t) => t.value === id)?.label : undefined);
  const assigneeLabel = (item: (typeof items)[number]) =>
    assignees.find((a) => a.value === (item.assigned_user_id ? `user:${item.assigned_user_id}` : `trade:${item.assigned_trade_id}`))?.label ?? null;

  const searchable = items.map((item) => ({
    ...item,
    searchExtra: [tradeName(item.sheet_trade_id), tradeName(item.trade_id), tradeName(item.assigned_trade_id), assigneeLabel(item)]
      .filter(Boolean)
      .join(" "),
  }));
  const shown = filterOpenItems(searchable, filters, { id: me.id, tradeIds: myTrade ? [myTrade as string] : [] }, now);
  const groups: Group[] = groupBySheet(shown).map((g) => ({
    sheetId: g.sheetId,
    name: g.name,
    level: g.level,
    fails: g.fails,
    items: g.items.map((item) => ({
      id: item.id,
      title: item.title,
      status: item.status,
      is_hold_point: item.is_hold_point,
      assignee: assigneeLabel(item),
      fails: failSummary(item),
      overdue: isOverdue(item, now),
    })),
  }));
  const levels = [...new Set(items.map((i) => i.level_zone).filter((l): l is string => Boolean(l)))].sort();
  const isDefault =
    filters.status === "needs_action" && !filters.trade && !filters.level && !filters.person && !filters.mine && !filters.q;

  return (
    <div className="space-y-4">
      <h2 className="text-xl font-semibold">Open items</h2>

      <FilterBar
        values={filters}
        defaultStatus="needs_action"
        statusOptions={OPEN_STATUS_FILTERS}
        trades={options.trades}
        levels={levels}
        people={options.people}
        toggleLabel="My items"
        searchLabel="Search items"
        searchPlaceholder="Search item, sheet, trade, company, level or person"
      />

      {shown.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-600">
          {isDefault ? "Nothing needs action on this project." : "No items match these filters."}
        </p>
      ) : (
        <>
          <p className="text-sm text-slate-700" role="status">
            {shown.length} {shown.length === 1 ? "item" : "items"}
            {filters.status === "needs_action" ? (shown.length === 1 ? " needs action" : " need action") : ""} across {groups.length}{" "}
            {groups.length === 1 ? "sheet" : "sheets"}
          </p>
          <OpenItemGroups projectId={projectId} groups={groups} />
        </>
      )}
    </div>
  );
}
