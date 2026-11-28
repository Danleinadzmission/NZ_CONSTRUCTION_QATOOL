"use client";

import { usePathname, useRouter } from "next/navigation";
import type { ProjectSummary } from "@/lib/types";
import { currentProjectId } from "./currentProject";

// Drop-down of the projects this person can see (already filtered by RLS).
export function ProjectSwitcher({ projects }: { projects: ProjectSummary[] }) {
  const router = useRouter();
  const pathname = usePathname();
  const selected = currentProjectId(pathname) ?? "";

  if (projects.length === 0) {
    return <p className="text-sm text-slate-500">No projects yet</p>;
  }

  return (
    <label className="block">
      <span className="sr-only">Switch project</span>
      <select
        value={selected}
        onChange={(event) => {
          const id = event.target.value;
          router.push(id ? `/projects/${id}` : "/projects");
        }}
        className="block w-full truncate rounded-lg border border-slate-300 bg-white py-2.5 pl-3 pr-8 text-sm font-medium text-slate-900 focus:border-teal-600 focus:outline-none focus:ring-2 focus:ring-teal-600/30"
      >
        <option value="">Choose a project</option>
        {projects.map((project) => (
          <option key={project.id} value={project.id}>
            {project.name}
          </option>
        ))}
      </select>
    </label>
  );
}
