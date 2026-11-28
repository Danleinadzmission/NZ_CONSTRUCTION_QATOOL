import Link from "next/link";
import { getAdminCompanies } from "@/lib/data";
import { NewProjectForm } from "./NewProjectForm";

export const metadata = { title: "New project" };

export default async function NewProjectPage() {
  const companies = await getAdminCompanies();

  if (companies.length === 0) {
    return (
      <div className="space-y-3">
        <h1 className="text-2xl font-semibold">New project</h1>
        <p className="text-slate-600">Only company admins can create projects.</p>
        <Link href="/projects" className="text-teal-700 underline">
          Back to projects
        </Link>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <div>
        <Link href="/projects" className="text-sm text-teal-700 underline">
          All projects
        </Link>
        <h1 className="mt-2 text-2xl font-semibold">New project</h1>
      </div>
      <div className="rounded-2xl bg-white p-5 shadow-sm ring-1 ring-slate-200 sm:p-6">
        <NewProjectForm companies={companies.map((c) => ({ value: c.companyId, label: c.companyName }))} />
      </div>
    </div>
  );
}
