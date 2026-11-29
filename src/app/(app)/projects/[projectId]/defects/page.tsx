import { getCurrentUser, getProject } from "@/lib/data";
import { getDefectRole, getDefectsData, getQaItemForDefect } from "@/lib/defects/data";
import {
  DEFECT_PRIORITIES,
  DEFECT_STATUSES,
  type DefectFilters,
  type DefectPriority,
  type DefectStatus,
  filterDefects,
} from "@/lib/defects/rules";
import { mostUsedTrades } from "@/lib/photos/stamp";
import { getSheetFormOptions } from "@/lib/qa/options";
import { createClient } from "@/lib/supabase/server";
import { nzDate } from "@/lib/time/nz";
import { DefectsView } from "./DefectsView";

export const metadata = { title: "Defects" };

// Defects on the project: tiles, By trade (with sending each trade their list)
// and All defects with filters. RLS limits a subcontractor to their own trade's.
export default async function DefectsPage({ params, searchParams }: PageProps<"/projects/[projectId]/defects">) {
  const { projectId } = await params;
  const q = await searchParams;
  const pick = (key: string) => (typeof q[key] === "string" && q[key] ? (q[key] as string) : null);

  const supabase = await createClient();
  const [{ role }, data, options, me, project, { data: sheets }] = await Promise.all([
    getDefectRole(projectId),
    getDefectsData(projectId),
    getSheetFormOptions(projectId),
    getCurrentUser(),
    getProject(projectId),
    supabase.from("qa_sheets").select("id, name, level_zone").eq("project_id", projectId).is("archived_at", null).order("name"),
  ]);

  const status = pick("status");
  const priority = pick("priority");
  const filters: DefectFilters = {
    trade: pick("trade"),
    level: pick("level"),
    zone: pick("zone"),
    status: status && ([...DEFECT_STATUSES, "overdue"] as string[]).includes(status) ? (status as DefectStatus | "overdue") : null,
    priority: priority && (DEFECT_PRIORITIES as string[]).includes(priority) ? (priority as DefectPriority) : null,
    walk: pick("walk"),
  };
  const filtered = Object.values(filters).some(Boolean);
  const today = nzDate(new Date());

  // "Create defect from this item" comes here with ?fromItem=<item id>.
  const fromItemId = role === "staff" ? pick("fromItem") : null;
  const item = fromItemId ? await getQaItemForDefect(fromItemId) : null;
  const fromItem = item && item.projectId === projectId ? item : null;

  // Trade buttons: the trades with the most defects on this project first.
  const usage: Record<string, number> = {};
  for (const d of data.defects) usage[d.project_trade_id] = (usage[d.project_trade_id] ?? 0) + 1;
  const distinct = (values: (string | null)[]) => [...new Set(values.filter((v): v is string => Boolean(v)))].sort();

  const view = role === "trade" || filtered || pick("view") === "all" || pick("defect") ? "all" : "trade";

  return (
    <DefectsView
      projectId={projectId}
      projectName={project?.name ?? ""}
      me={{ id: me.id, name: me.fullName || me.email }}
      role={role}
      defects={data.defects}
      shown={filterDefects(data.defects, filters, today)}
      photos={data.photos}
      walks={data.walks}
      sends={data.sends}
      trades={options.trades}
      tradeOrder={mostUsedTrades(options.trades, usage)}
      sheets={(sheets ?? []).map((s) => ({ value: s.id, label: [s.name, s.level_zone].filter(Boolean).join(" · ") }))}
      levels={distinct(data.defects.map((d) => d.level))}
      zones={distinct(data.defects.map((d) => d.zone))}
      view={view}
      filters={filters}
      filtered={filtered}
      today={today}
      initialDefectId={pick("defect")}
      fromItem={fromItem}
    />
  );
}
