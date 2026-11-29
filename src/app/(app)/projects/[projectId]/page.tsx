import { notFound } from "next/navigation";
import { getProject } from "@/lib/data";
import { formatNzDate } from "@/lib/format";
import type { Project } from "@/lib/types";

export default async function ProjectOverviewPage({ params }: PageProps<"/projects/[projectId]">) {
  const { projectId } = await params;
  const data = await getProject(projectId);
  if (!data) notFound();
  const project: Project = data;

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

      <section className="grid gap-4 sm:grid-cols-3">
        {["QA progress", "Open items", "Defects"].map((title) => (
          <div key={title} className="rounded-2xl border border-dashed border-slate-300 bg-white p-5">
            <h2 className="font-semibold text-slate-700">{title}</h2>
            <p className="mt-1 text-sm text-slate-500">Coming in a later stage.</p>
          </div>
        ))}
      </section>
    </div>
  );
}
