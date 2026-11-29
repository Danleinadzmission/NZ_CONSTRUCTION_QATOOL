import Link from "next/link";
import { redirect } from "next/navigation";
import { getMyMemberships } from "@/lib/data";
import { createClient } from "@/lib/supabase/server";
import { NewTemplateForm } from "./NewTemplateForm";

export const metadata = { title: "New template" };

export default async function NewTemplatePage() {
  const [company] = await getMyMemberships();
  if (!company) redirect("/projects");
  const supabase = await createClient();
  const { data: canAuthor } = await supabase.rpc("can_author", { target_company_id: company.companyId });
  if (!canAuthor) redirect("/templates");

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <div>
        <Link href="/templates" className="text-sm text-teal-700 underline">Template library</Link>
        <h1 className="mt-2 text-2xl font-semibold">New template</h1>
      </div>
      <div className="rounded-2xl bg-white p-5 shadow-sm ring-1 ring-slate-200 sm:p-6">
        <NewTemplateForm companyId={company.companyId} />
      </div>
    </div>
  );
}
