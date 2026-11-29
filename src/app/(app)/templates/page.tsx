import Link from "next/link";
import { redirect } from "next/navigation";
import { getMyMemberships } from "@/lib/data";
import { formatNzDate } from "@/lib/format";
import { createClient } from "@/lib/supabase/server";
import { TEMPLATE_STATUS_LABELS } from "./labels";

export const metadata = { title: "Templates" };

export default async function TemplatesPage() {
  const [company] = await getMyMemberships();
  if (!company) redirect("/projects"); // guests don't see the library
  const supabase = await createClient();
  const [{ data: canAuthor }, { data: templates }] = await Promise.all([
    supabase.rpc("can_author", { target_company_id: company.companyId }),
    supabase
      .from("templates")
      .select("id, name, description, status, updated_at, template_sections(id, template_items(count))")
      .eq("company_id", company.companyId)
      .order("name"),
  ]);

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-4">
        <div>
          <p className="text-sm text-slate-500">{company.companyName}</p>
          <h1 className="text-2xl font-semibold">Template library</h1>
        </div>
        {canAuthor && (
          <Link href="/templates/new" className="rounded-lg bg-teal-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-teal-800">
            New template
          </Link>
        )}
      </div>
      {!canAuthor && (
        <p className="text-sm text-slate-600">You can use published templates. Ask an admin for authoring rights to build your own.</p>
      )}

      {(templates ?? []).length === 0 ? (
        <p className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-600">
          No templates yet.
        </p>
      ) : (
        <ul className="grid gap-3 sm:grid-cols-2">
          {(templates ?? []).map((template) => {
            const sections = template.template_sections ?? [];
            const itemCount = sections.reduce(
              (sum, s) => sum + ((s.template_items as { count: number }[] | null)?.[0]?.count ?? 0),
              0,
            );
            return (
              <li key={template.id}>
                <Link
                  href={`/templates/${template.id}`}
                  className="block h-full rounded-2xl bg-white p-5 shadow-sm ring-1 ring-slate-200 hover:ring-teal-600"
                >
                  <div className="flex items-start justify-between gap-3">
                    <h2 className="font-semibold">{template.name}</h2>
                    <span
                      className={`shrink-0 rounded-full px-2 py-0.5 text-xs ${
                        template.status === "approved" ? "bg-teal-50 text-teal-800" : "bg-slate-100 text-slate-700"
                      }`}
                    >
                      {TEMPLATE_STATUS_LABELS[template.status as keyof typeof TEMPLATE_STATUS_LABELS]}
                    </span>
                  </div>
                  {template.description && <p className="mt-1 text-sm text-slate-600">{template.description}</p>}
                  <p className="mt-2 text-xs text-slate-500">
                    {sections.length} sections · {itemCount} items · updated {formatNzDate(new Date(template.updated_at))}
                  </p>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
