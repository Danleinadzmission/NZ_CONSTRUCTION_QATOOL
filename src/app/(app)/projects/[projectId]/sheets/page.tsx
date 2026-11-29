import Link from "next/link";
import { FailBadge, ProgressBar } from "@/components/qa/badges";
import { getQaRole } from "@/lib/qa/data";
import { getSheetFormOptions } from "@/lib/qa/options";
import { rollUp } from "@/lib/qa/progress";
import { createClient } from "@/lib/supabase/server";

export const metadata = { title: "QA sheets" };

const STATUS_FILTERS = [
  { value: "", label: "Any status" },
  { value: "not_started", label: "Not started" },
  { value: "in_progress", label: "Under way" },
  { value: "has_fails", label: "Has fails" },
  { value: "complete", label: "Complete" },
];

export default async function SheetsPage({ params, searchParams }: PageProps<"/projects/[projectId]/sheets">) {
  const { projectId } = await params;
  const query = await searchParams;
  const status = typeof query.status === "string" ? query.status : "";
  const trade = typeof query.trade === "string" ? query.trade : "";
  const level = typeof query.level === "string" ? query.level : "";

  const supabase = await createClient();
  const [role, options, { data: sheets }, { data: items }] = await Promise.all([
    getQaRole(projectId),
    getSheetFormOptions(projectId),
    supabase
      .from("qa_sheets")
      .select("id, name, level_zone, project_trade_id, assigned_to, created_at")
      .eq("project_id", projectId)
      .order("created_at"),
    supabase.from("qa_items").select("sheet_id, status").eq("project_id", projectId).is("removed_at", null),
  ]);

  const rows = (sheets ?? []).map((sheet) => {
    const progress = rollUp((items ?? []).filter((i) => i.sheet_id === sheet.id));
    return {
      ...sheet,
      progress,
      tradeName: options.trades.find((t) => t.value === sheet.project_trade_id)?.label,
      personName: options.people.find((p) => p.value === sheet.assigned_to)?.label,
    };
  });
  const levels = [...new Set(rows.map((r) => r.level_zone).filter((l): l is string => Boolean(l)))].sort();

  const shown = rows.filter((row) => {
    const p = row.progress;
    const statusOk =
      !status ||
      (status === "not_started" && p.done === 0 && p.open === 0) ||
      (status === "in_progress" && (p.done > 0 || p.open > 0) && p.done < p.total) ||
      (status === "has_fails" && p.fails > 0) ||
      (status === "complete" && p.total > 0 && p.done === p.total);
    return statusOk && (!trade || row.project_trade_id === trade) && (!level || row.level_zone === level);
  });

  const select = "rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm";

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

      <form className="flex flex-wrap gap-2">
        <select name="status" defaultValue={status} aria-label="Status" className={select}>
          {STATUS_FILTERS.map((f) => (
            <option key={f.value} value={f.value}>{f.label}</option>
          ))}
        </select>
        <select name="trade" defaultValue={trade} aria-label="Trade" className={select}>
          <option value="">Any trade</option>
          {options.trades.map((t) => (
            <option key={t.value} value={t.value}>{t.label}</option>
          ))}
        </select>
        <select name="level" defaultValue={level} aria-label="Level or zone" className={select}>
          <option value="">Any level</option>
          {levels.map((l) => (
            <option key={l} value={l}>{l}</option>
          ))}
        </select>
        <button className="rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm font-medium">Filter</button>
        {(status || trade || level) && (
          <Link href={`/projects/${projectId}/sheets`} className="self-center text-sm text-teal-700 underline">Clear</Link>
        )}
      </form>

      {shown.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-600">
          {rows.length === 0 ? "No QA sheets yet." : "No sheets match these filters."}
        </p>
      ) : (
        <ul className="grid gap-3 lg:grid-cols-2">
          {shown.map((row) => (
            <li key={row.id}>
              <Link
                href={`/projects/${projectId}/sheets/${row.id}`}
                className="block h-full space-y-3 rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200 hover:ring-teal-600"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="font-semibold">{row.name}</p>
                    <p className="text-sm text-slate-600">
                      {[row.level_zone, row.tradeName].filter(Boolean).join(" · ") || "No level or trade"}
                    </p>
                  </div>
                  <FailBadge count={row.progress.fails} />
                </div>
                <ProgressBar progress={row.progress} />
                <p className="text-xs text-slate-500">
                  {row.personName ? `Assigned to ${row.personName}` : "Not assigned"} · {row.progress.inProgress} in progress
                </p>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
