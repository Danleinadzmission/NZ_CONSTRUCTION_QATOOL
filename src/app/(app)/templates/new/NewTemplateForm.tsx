"use client";

import { useActionState } from "react";
import { Field, FormMessage, SubmitButton } from "@/components/form";
import { createTemplate } from "../actions";

export function NewTemplateForm({ companyId }: { companyId: string }) {
  const [state, formAction] = useActionState(createTemplate.bind(null, companyId), {});
  return (
    <form action={formAction} className="space-y-4">
      <FormMessage state={state} />
      <Field label="Template name" name="name" required placeholder="e.g. Slab pre-pour" />
      <Field label="Description" name="description" placeholder="Optional" />
      <div className="sm:w-48">
        <SubmitButton pendingText="Creating…">Create and add items</SubmitButton>
      </div>
    </form>
  );
}
