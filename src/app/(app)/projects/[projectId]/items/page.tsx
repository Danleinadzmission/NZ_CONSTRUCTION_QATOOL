import Link from "next/link";
import { HoldPointBadge, ProgressBar, StatusPill } from "@/components/qa/badges";
import { getAssigneeOptions, getProjectItems } from "@/lib/qa/data";
import { filterItems, many } from "@/lib/qa/filters";
import { isOverdue } from "@/lib/time/nz";
import { getSheetFormOptions } from "@/lib/qa/options";
import { rollUp } from "@/lib/qa/progress";
import { QA_STATUSES, QA_STATUS_LABELS, failSummary } from "@/lib/qa/status";
import type { QaStatus } from "@/lib/types";

export const metadata = { title: "All items" };

// The team QA list: every item on the project, with filters that combine.
export default async function AllItemsPage({ params, searchParams }: PageProps<"/projects/[projectId]/items">) {
  const { projectId } = await params;
  const query = await searchParams;
  const statuses = many(query.status).filter((s): s is QaStatus => (QA_STATUSES as string[]).includes(s));
  const people = many(query.person);
  const tradeId = typeof query.trade === "string" && query.trade ? query.trade : null;
  const level = typeof query.level === "string" && query.level ? query.level : null;
  const overdueOnly = query.overdue === "1";
  const now = new Date();

  const [items, options, assignees] = await Promise.all([
    getProjectItems(projectId),
    getSheetFormOptions(projectId),
    getAssigneeOptions(projectId),
  ]);
  const shown = filterItems(items, { statuses, tradeId, level, people })
    .filter((item) => !overdueOnly || isOverdue(item, now))
    .sort(
    (a, b) => a.sheet_name.localeCompare(b.sheet_name) || a.position - b.position,
  );
  const levels = [...new Set(items.map((i) => i.level_zone).filter((l): l is string => Boolean(l)))].sort();
  const assigneeLabel = (item: (typeof items)[number]) =>
    assignees.find(
      (a) => a.value === (item.assigned_user_id ? `user:${item.assigned_user_id}` : `trade:${item.assigned_trade_id}`),
    )?.label;
  const filtered = statuses.length > 0 || people.length > 0 || tradeId || level || overdueOnly;

  return (
    <div className="space-y-4">
      <h2 className="text-xl font-semibold">All items</h2>

      <form className="space-y-3 rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200">
        <fieldset>
          <legend className="mb-1 text-sm font-medium text-slate-700">Status</legend>
          <div className="flex flex-wrap gap-2">
            <label className="flex items-center gap-2 rounded-full border border-red-300 px-3 py-1.5 text-sm text-red-900">
              <input type="checkbox" name="overdue" value="1" defaultChecked={overdueOnly} className="h-4 w-4 accent-red-700" />
              Overdue only
            </label>
            {QA_STATUSES.map((s) => (
              <label key={s} className="flex items-center gap-2 rounded-full border border-slate-300 px-3 py-1.5 text-sm">
                <input type="checkbox" name="status" value={s} defaultChecked={statuses.includes(s)} className="h-4 w-4 accent-teal-700" />
                {QA_STATUS_LABELS[s]}
              </label>
            ))}
          </div>
        </fieldset>
        <fieldset>
          <legend className="mb-1 text-sm font-medium text-slate-700">Assigned to (pick one or more)</legend>
          <div className="flex flex-wrap gap-2">
            {options.people.map((p) => (
              <label key={p.value} className="flex items-center gap-2 rounded-full border border-slate-300 px-3 py-1.5 text-sm">
                <input type="checkbox" name="person" value={p.value} defaultChecked={people.includes(p.value)} className="h-4 w-4 accent-teal-700" />
                {p.label}
              </label>
            ))}
          </div>
        </fieldset>
        <div className="flex flex-wrap gap-2">
          <select name="trade" defaultValue={tradeId ?? ""} aria-label="Trade" className="rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm">
            <option value="">Any trade</option>
            {options.trades.map((t) => (
              <option key={t.value} value={t.value}>{t.label}</option>
            ))}
          </select>
          <select name="level" defaultValue={level ?? ""} aria-label="Level or zone" className="rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm">
            <option value="">Any level</option>
            {levels.map((l) => (
              <option key={l} value={l}>{l}</option>
            ))}
          </select>
          <button className="rounded-lg bg-teal-700 px-4 py-2.5 text-sm font-semibold text-white">Apply filters</button>
          {filtered && (
            <Link href={`/projects/${projectId}/items`} className="self-center text-sm text-teal-700 underline">Clear</Link>
          )}
        </div>
      </form>

      <div className="rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200">
        <p className="mb-2 text-sm text-slate-700">
          {shown.length} {shown.length === 1 ? "item" : "items"}
          {filtered ? " match these filters" : ""}
        </p>
        <ProgressBar progress={rollUp(shown)} />
      </div>

      {shown.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-600">No items.</p>
      ) : (
        <ul className="divide-y divide-slate-100 overflow-hidden rounded-2xl bg-white shadow-sm ring-1 ring-slate-200">
          {shown.map((item) => {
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
                      {[item.sheet_name, item.level_zone].filter(Boolean).join(" · ")}
                      {fails && <span className="ml-2 text-xs text-slate-500">{fails}</span>}
                      {isOverdue(item, now) && <span className="ml-2 text-xs font-medium text-red-800">Overdue</span>}
                    </p>
                  </div>
                  <span className="text-sm text-slate-600">{assigneeLabel(item) ?? "Not assigned"}</span>
                  <StatusPill status={item.status} />
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
