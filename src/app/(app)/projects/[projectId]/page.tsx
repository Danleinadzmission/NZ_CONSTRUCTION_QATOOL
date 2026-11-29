import Link from "next/link";
import { notFound } from "next/navigation";
import { ProgressBar } from "@/components/qa/badges";
import { getProject } from "@/lib/data";
import { formatNzDate } from "@/lib/format";
import { needsAction } from "@/lib/qa/open-items";
import { rollUp } from "@/lib/qa/progress";
import { createClient } from "@/lib/supabase/server";
import { isOverdue, nzDate } from "@/lib/time/nz";
import { countDefects, type DefectStatus } from "@/lib/defects/rules";
import type { Project, QaStatus } from "@/lib/types";

export default async function ProjectOverviewPage({ params }: PageProps<"/projects/[projectId]">) {
  const { projectId } = await params;
  const data = await getProject(projectId);
  if (!data) notFound();
  const project: Project = data;

  // Every item this person can see on the project (RLS filters it), rolled up.
  const supabase = await createClient();
  // Archived sheets are left out of the totals.
  const { data: items } = await supabase
    .from("qa_items")
    .select("status, reminder_due_at, is_hold_point, qa_sheets!inner(archived_at)")
    .eq("project_id", projectId)
    .is("removed_at", null)
    .is("qa_sheets.archived_at", null);
  const progress = rollUp(items ?? []);
  const now = new Date();
  const overdue = (items ?? []).filter((i) => isOverdue({ status: i.status as QaStatus, reminder_due_at: i.reminder_due_at }, now)).length;
  // Same rule as the Open items page.
  const open = (items ?? []).filter((i) => needsAction({ status: i.status as QaStatus, reminder_due_at: i.reminder_due_at, is_hold_point: i.is_hold_point }, now)).length;
  const base = `/projects/${projectId}`;
  const { data: defectRows } = await supabase
    .from("defects")
    .select("status, due_date")
    .eq("project_id", projectId)
    .is("removed_at", null);
  const defects = countDefects(
    (defectRows ?? []).map((d) => ({ status: d.status as DefectStatus, due_date: d.due_date })),
    nzDate(now),
  );

  const details = [
    { label: "Site address", value: project.site_address },
    { label: "Client", value: project.client },
    { label: "Consent number", value: project.consent_number },
    { label: "Council", value: project.council },
    { label: "Start date", value: formatNzDate(project.start_date) },
    { label: "Target completion", value: formatNzDate(project.target_completion) },
    { label: "Status", value: project.status === "active" ? "Active" : "Completed" },
  ];

  return (
    <div className="space-y-6">
      <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Link href={`${base}/sheets`} className="rounded-2xl bg-white p-5 shadow-sm ring-1 ring-slate-200 hover:ring-teal-600">
          <h2 className="mb-3 font-semibold">QA progress</h2>
          <ProgressBar progress={progress} />
        </Link>
        <Link
          href={`${base}/items`}
          className="rounded-2xl bg-white p-5 shadow-sm ring-1 ring-slate-200 hover:ring-teal-600"
        >
          <h2 className="font-semibold">Open items</h2>
          <p className="mt-2 text-3xl font-semibold">{open}</p>
          <p className="text-sm text-slate-600">Need action: failed, in progress or hold points</p>
        </Link>
        <Link href={`${base}/items?status=overdue`} className="rounded-2xl bg-white p-5 shadow-sm ring-1 ring-slate-200 hover:ring-teal-600">
          <h2 className="font-semibold">Overdue</h2>
          <p className={`mt-2 text-3xl font-semibold ${overdue > 0 ? "text-red-700" : ""}`}>{overdue}</p>
          <p className="text-sm text-slate-600">Reminder passed, still open</p>
        </Link>
        <Link href={`${base}/items?status=fail`} className="rounded-2xl bg-white p-5 shadow-sm ring-1 ring-slate-200 hover:ring-teal-600">
          <h2 className="font-semibold">Fails</h2>
          <p className={`mt-2 text-3xl font-semibold ${progress.fails > 0 ? "text-red-700" : ""}`}>{progress.fails}</p>
          <p className="text-sm text-slate-600">Waiting to be fixed and rechecked</p>
        </Link>
      </section>

      <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4" aria-label="Defects">
        <Link href={`${base}/defects?view=all&status=open`} className="rounded-2xl bg-white p-5 shadow-sm ring-1 ring-slate-200 hover:ring-teal-600">
          <h2 className="font-semibold">Open defects</h2>
          <p className="mt-2 text-3xl font-semibold">{defects.open}</p>
          <p className="text-sm text-slate-600">{defects.fixed} fixed, awaiting check</p>
        </Link>
        <Link href={`${base}/defects?view=all&status=overdue`} className="rounded-2xl bg-white p-5 shadow-sm ring-1 ring-slate-200 hover:ring-teal-600">
          <h2 className="font-semibold">Overdue defects</h2>
          <p className={`mt-2 text-3xl font-semibold ${defects.overdue > 0 ? "text-red-700" : ""}`}>{defects.overdue}</p>
          <p className="text-sm text-slate-600">Past their due date, not closed</p>
        </Link>
      </section>

      <section className="rounded-2xl bg-white p-5 shadow-sm ring-1 ring-slate-200">
        <h2 className="mb-3 font-semibold">Project details</h2>
        <dl className="grid gap-x-6 gap-y-3 sm:grid-cols-2">
          {details.map((detail) => (
            <div key={detail.label}>
              <dt className="text-xs text-slate-500">{detail.label}</dt>
              <dd className="text-sm text-slate-900">{detail.value || "—"}</dd>
            </div>
          ))}
        </dl>
      </section>
    </div>
  );
}
