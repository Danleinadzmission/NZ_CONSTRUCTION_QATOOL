"use client";

import { useActionState } from "react";
import { Field, FormMessage, SelectField, SubmitButton } from "@/components/form";
import { createProject } from "../actions";

type Option = { value: string; label: string };

export function NewProjectForm({ companies }: { companies: Option[] }) {
  const [state, formAction] = useActionState(createProject, {});
  return (
    <form action={formAction} className="space-y-4">
      <FormMessage state={state} />
      {companies.length > 1 ? (
        <SelectField label="Company" name="company_id" options={companies} required />
      ) : (
        <input type="hidden" name="company_id" value={companies[0].value} />
      )}
      <Field label="Project name" name="name" required placeholder="e.g. Ponsonby Office Fit-out" />
      <Field label="Site address" name="site_address" autoComplete="street-address" />
      <Field label="Client" name="client" />
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Consent number" name="consent_number" placeholder="e.g. BCO10345678" />
        <Field label="Council" name="council" placeholder="e.g. Auckland Council" />
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Start date" name="start_date" type="date" />
        <Field label="Target completion" name="target_completion" type="date" />
      </div>
      <SubmitButton pendingText="Creating…">Create project</SubmitButton>
    </form>
  );
}
