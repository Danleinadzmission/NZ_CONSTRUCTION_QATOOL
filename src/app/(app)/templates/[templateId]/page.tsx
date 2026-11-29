import Link from "next/link";
import { HoldPointBadge } from "@/components/qa/badges";
import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import type { TemplateStatus } from "@/lib/types";
import type { BuilderSection } from "../actions";
import { TEMPLATE_STATUS_LABELS } from "../labels";
import { TemplateBuilder } from "./TemplateBuilder";

export const metadata = { title: "Template" };

export default async function TemplatePage({ params }: PageProps<"/templates/[templateId]">) {
  const { templateId } = await params;
  const supabase = await createClient();
  const { data: template } = await supabase
    .from("templates")
    .select(
      "id, company_id, name, description, status, template_sections(id, title, position, template_items(id, title, requirement, source, is_hold_point, position))",
    )
    .eq("id", templateId)
    .maybeSingle();
  if (!template) notFound();
  const { data: canAuthor } = await supabase.rpc("can_author", { target_company_id: template.company_id });

  const sections: BuilderSection[] = [...(template.template_sections ?? [])]
    .sort((a, b) => a.position - b.position)
    .map((section) => ({
      title: section.title,
      items: [...(section.template_items ?? [])]
        .sort((a, b) => a.position - b.position)
        .map((item) => ({
          title: item.title,
          requirement: item.requirement ?? "",
          source: item.source ?? "",
          is_hold_point: item.is_hold_point,
        })),
    }));

  const status = template.status as TemplateStatus;

  return (
    <div className="space-y-6">
      <div>
        <Link href="/templates" className="text-sm text-teal-700 underline">Template library</Link>
        <div className="mt-2 flex flex-wrap items-center gap-3">
          <h1 className="text-2xl font-semibold">{template.name}</h1>
          <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs text-slate-700">{TEMPLATE_STATUS_LABELS[status]}</span>
        </div>
      </div>

      {canAuthor ? (
        <TemplateBuilder
          templateId={template.id}
          initialName={template.name}
          initialDescription={template.description ?? ""}
          initialSections={sections}
          published={status === "approved"}
        />
      ) : (
        <ReadOnlyTemplate description={template.description} sections={sections} />
      )}
    </div>
  );
}

function ReadOnlyTemplate({ description, sections }: { description: string | null; sections: BuilderSection[] }) {
  return (
    <div className="space-y-4">
      {description && <p className="text-slate-600">{description}</p>}
      {sections.map((section, i) => (
        <section key={i} className="rounded-2xl bg-white p-5 shadow-sm ring-1 ring-slate-200">
          <h2 className="mb-2 font-semibold">{section.title}</h2>
          <ul className="divide-y divide-slate-100">
            {section.items.map((item, j) => (
              <li key={j} className="py-2 text-sm">
                <p className="font-medium">
                  {item.title}
                  {item.is_hold_point && <HoldPointBadge />}
                </p>
                <p className="text-slate-600">{[item.requirement, item.source].filter(Boolean).join(" · ")}</p>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
