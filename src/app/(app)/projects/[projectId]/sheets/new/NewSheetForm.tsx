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
  const errors = state.fieldErrors ?? {};
  const typed = state.values;
  return (
    // noValidate: our own messages show under each field instead of the browser's.
    <form action={formAction} noValidate className="space-y-4">
      <FormMessage state={state} />
      <SelectField
        label="Start from"
        name="template_id"
        placeholder="Blank sheet"
        options={templates}
        defaultValue={typed ? typed.template_id : templates[0]?.value}
      />
      <p className="-mt-2 text-xs text-slate-500">
        The sheet gets its own copy of the template, so later template changes won&apos;t affect it.
      </p>
      <Field label="Sheet name" name="name" required placeholder="e.g. Ground floor slab" defaultValue={typed?.name} error={errors.name} />
      <Field
        label="Level or zone"
        name="level_zone"
        required
        placeholder="e.g. Ground floor, Level 3, Zone B"
        defaultValue={typed?.level_zone}
        error={errors.level_zone}
      />
      <SelectField
        label="Trade"
        name="project_trade_id"
        required
        placeholder="Pick a trade"
        options={trades}
        defaultValue={typed?.project_trade_id}
        error={errors.project_trade_id}
      />
      {trades.length === 0 && <p className="-mt-2 text-sm text-slate-600">Add trades to the project&apos;s trade list first (Trades tab).</p>}
      <SelectField label="Assigned to (optional)" name="assigned_to" placeholder="No one yet" options={people} defaultValue={typed?.assigned_to} />
      <div className="sm:w-48">
        <SubmitButton pendingText="Creating…">Create sheet</SubmitButton>
      </div>
    </form>
  );
}
