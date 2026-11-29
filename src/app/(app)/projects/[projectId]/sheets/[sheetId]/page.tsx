import Link from "next/link";
import { notFound } from "next/navigation";
import { getCurrentUser, getProject } from "@/lib/data";
import { getAssigneeOptions, getQaRole, getSheet } from "@/lib/qa/data";
import { createClient } from "@/lib/supabase/server";
import { getSheetFormOptions } from "@/lib/qa/options";
import { SheetView } from "./SheetView";

export const metadata = { title: "QA sheet" };

export default async function SheetPage({ params, searchParams }: PageProps<"/projects/[projectId]/sheets/[sheetId]">) {
  const { projectId, sheetId } = await params;
  const { item } = await searchParams;
  const supabase = await createClient();
  const [data, role, assignees, options, me, project, { data: usage }] = await Promise.all([
    getSheet(sheetId),
    getQaRole(projectId),
    getAssigneeOptions(projectId),
    getSheetFormOptions(projectId),
    getCurrentUser(),
    getProject(projectId),
    // How often each trade has been tagged on this project, for "most used first".
    supabase.from("qa_photos").select("project_trade_id").eq("project_id", projectId).not("project_trade_id", "is", null),
  ]);
  const tradeUsage: Record<string, number> = {};
  for (const row of usage ?? []) tradeUsage[row.project_trade_id] = (tradeUsage[row.project_trade_id] ?? 0) + 1;
  if (!data || data.sheet.project_id !== projectId) notFound();
  const { sheet, sections, items, photos, reminders } = data;

  const tradeName = options.trades.find((t) => t.value === sheet.project_trade_id)?.label;
  const personName = options.people.find((p) => p.value === sheet.assigned_to)?.label;

  return (
    <div className="space-y-4">
      <div>
        <Link href={`/projects/${projectId}/sheets`} className="text-sm text-teal-700 underline">QA sheets</Link>
        <h2 className="mt-1 text-xl font-semibold">{sheet.name}</h2>
        <p className="text-sm text-slate-600">
          {[sheet.level_zone, tradeName, personName && `Assigned to ${personName}`, sheet.template_name && `From ${sheet.template_name}`]
            .filter(Boolean)
            .join(" · ")}
        </p>
      </div>
      <SheetView
        projectId={projectId}
        sheet={{
          id: sheet.id,
          name: sheet.name,
          level_zone: sheet.level_zone,
          project_trade_id: sheet.project_trade_id,
          assigned_to: sheet.assigned_to,
        }}
        sections={sections}
        items={items}
        role={role}
        assignees={assignees}
        trades={options.trades}
        people={options.people}
        initialItemId={typeof item === "string" ? item : null}
        photos={photos}
        reminders={reminders}
        tradeUsage={tradeUsage}
        me={{ id: me.id, name: me.fullName || me.email }}
        projectName={project?.name ?? ""}
      />
    </div>
  );
}
