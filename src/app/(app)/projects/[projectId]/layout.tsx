import { notFound } from "next/navigation";
import { ProjectTabs } from "@/components/ProjectTabs";
import { getProject } from "@/lib/data";

export default async function ProjectLayout({ children, params }: LayoutProps<"/projects/[projectId]">) {
  const { projectId } = await params;
  // RLS returns nothing if this person can't see the project, so they get a 404.
  const project = await getProject(projectId);
  if (!project) notFound();

  return (
    <div className="space-y-6">
      <div>
        <p className="text-sm text-slate-500">{project.site_address || "Project"}</p>
        <h1 className="text-2xl font-semibold">{project.name}</h1>
      </div>
      <ProjectTabs projectId={project.id} />
      {children}
    </div>
  );
}
