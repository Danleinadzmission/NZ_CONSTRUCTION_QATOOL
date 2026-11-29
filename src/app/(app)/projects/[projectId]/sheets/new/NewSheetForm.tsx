"use client";

import { useActionState } from "react";
import { Field, FormMessage, SelectField, SubmitButton } from "@/components/form";
import { createSheet } from "../actions";

type Option = { value: string; label: string };

export function NewSheetForm({
  projectId,
  templates,
  trades,
  people,
}: {
  projectId: string;
  templates: Option[];
  trades: Option[];
  people: Option[];
}) {
  const [state, formAction] = useActionState(createSheet.bind(null, projectId), {});
  return (
    <form action={formAction} className="space-y-4">
      <FormMessage state={state} />
      <SelectField
        label="Start from"
        name="template_id"
        placeholder="Blank sheet"
        options={templates}
        defaultValue={templates[0]?.value}
      />
      <p className="-mt-2 text-xs text-slate-500">
        The sheet gets its own copy of the template, so later template changes won&apos;t affect it.
      </p>
      <Field label="Sheet name" name="name" required placeholder="e.g. Ground floor slab" />
      <Field label="Level or zone" name="level_zone" placeholder="e.g. Ground floor, Level 3, Zone B" />
      <SelectField label="Trade" name="project_trade_id" placeholder="No trade" options={trades} />
      <SelectField label="Assigned to" name="assigned_to" placeholder="No one yet" options={people} />
      <div className="sm:w-48">
        <SubmitButton pendingText="Creating…">Create sheet</SubmitButton>
      </div>
    </form>
  );
}
