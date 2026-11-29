import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getProject } from "@/lib/data";
import { getQaRole } from "@/lib/qa/data";
import { getSheetFormOptions } from "@/lib/qa/options";
import { createClient } from "@/lib/supabase/server";
import { NewSheetForm } from "./NewSheetForm";

export const metadata = { title: "New QA sheet" };

export default async function NewSheetPage({ params }: PageProps<"/projects/[projectId]/sheets/new">) {
  const { projectId } = await params;
  const project = await getProject(projectId);
  if (!project) notFound();
  if ((await getQaRole(projectId)) !== "manager") redirect(`/projects/${projectId}/sheets`);

  const supabase = await createClient();
  const [{ data: templates }, options] = await Promise.all([
    supabase.from("templates").select("id, name").eq("company_id", project.company_id).eq("status", "approved").order("name"),
    getSheetFormOptions(projectId),
  ]);

  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <Link href={`/projects/${projectId}/sheets`} className="text-sm text-teal-700 underline">QA sheets</Link>
      <h2 className="text-xl font-semibold">New QA sheet</h2>
      <div className="rounded-2xl bg-white p-5 shadow-sm ring-1 ring-slate-200 sm:p-6">
        <NewSheetForm
          projectId={projectId}
          templates={(templates ?? []).map((t) => ({ value: t.id, label: t.name }))}
          trades={options.trades}
          people={options.people}
        />
      </div>
    </div>
  );
}
