import Link from "next/link";
import { redirect } from "next/navigation";
import { getAdminCompanies } from "@/lib/data";
import { InviteTeamForm } from "./InviteTeamForm";

export const metadata = { title: "Invite your team" };

// Shown once after sign-up. Can be skipped.
export default async function InviteTeamPage() {
  const [company] = await getAdminCompanies();
  if (!company) redirect("/projects");

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <div>
        <p className="text-sm text-slate-500">Welcome to Site QA</p>
        <h1 className="text-2xl font-semibold">Invite your team</h1>
        <p className="mt-1 text-sm text-slate-600">
          Add the people who work at {company.companyName}. Subcontractors are invited to a single project later, from the
          project&apos;s Team or Trades tab.
        </p>
      </div>
      <div className="rounded-2xl bg-white p-5 shadow-sm ring-1 ring-slate-200 sm:p-6">
        <InviteTeamForm companyId={company.companyId} />
      </div>
      <div className="text-center">
        <Link href="/projects" className="text-sm font-medium text-teal-700 underline">
          Skip for now
        </Link>
      </div>
    </div>
  );
}
