import Link from "next/link";
import { getAdminCompanies, getMyProjects } from "@/lib/data";

export const metadata = { title: "All projects" };

export default async function ProjectsPage() {
  const [projects, adminCompanies] = await Promise.all([getMyProjects(), getAdminCompanies()]);
  const canCreate = adminCompanies.length > 0;

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-4">
        <h1 className="text-2xl font-semibold">All projects</h1>
        {canCreate && (
          <Link
            href="/projects/new"
            className="rounded-lg bg-teal-700 px-4 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-teal-800"
          >
            New project
          </Link>
        )}
      </div>

      {projects.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center">
          <p className="font-medium">No projects yet</p>
          <p className="mt-1 text-sm text-slate-600">
            {canCreate
              ? "Create your first project to get started."
              : "You'll see projects here once someone adds you to one."}
          </p>
        </div>
      ) : (
        <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {projects.map((project) => (
            <li key={project.id}>
              <Link
                href={`/projects/${project.id}`}
                className="block h-full rounded-2xl bg-white p-5 shadow-sm ring-1 ring-slate-200 hover:ring-teal-600"
              >
                <div className="flex items-start justify-between gap-3">
                  <h2 className="font-semibold text-slate-900">{project.name}</h2>
                  {project.status === "completed" && (
                    <span className="shrink-0 rounded-full bg-slate-100 px-2 py-0.5 text-xs text-slate-600">Completed</span>
                  )}
                </div>
                <p className="mt-1 text-sm text-slate-600">{project.site_address || "No site address"}</p>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
