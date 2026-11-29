"use client";

import { useActionState, useState, useTransition } from "react";
import { Field, FormMessage, SelectField, SubmitButton } from "@/components/form";
import type { FormState, QaItem, QaSection } from "@/lib/types";
import {
  type ItemFields,
  addItem,
  addSection,
  editItem,
  moveItem,
  moveSection,
  removeItem,
  removeSection,
  renameSection,
  updateSheetDetails,
} from "../actions";

// Controls for editing a live sheet. Only shown to admins and construction managers;
// the database refuses these changes from anyone else.

type Option = { value: string; label: string };

function useRun() {
  const [pending, startTransition] = useTransition();
  const [result, setResult] = useState<FormState>({});
  function run(action: () => Promise<FormState>, after?: () => void) {
    startTransition(async () => {
      const res = await action();
      setResult(res);
      if (!res.error) after?.();
    });
  }
  return { pending, result, run };
}

function Result({ result }: { result: FormState }) {
  if (result.error) return <p role="alert" className="text-sm text-red-700">{result.error}</p>;
  return null;
}

const smallButton = "rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium disabled:opacity-40";

export function SheetDetailsForm({
  projectId,
  sheet,
  trades,
  people,
}: {
  projectId: string;
  sheet: { id: string; name: string; level_zone: string | null; project_trade_id: string | null; assigned_to: string | null };
  trades: Option[];
  people: Option[];
}) {
  const [state, formAction] = useActionState(updateSheetDetails.bind(null, projectId, sheet.id), {});
  return (
    <form action={formAction} className="space-y-4 rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200">
      <h3 className="font-semibold">Sheet details</h3>
      <FormMessage state={state} />
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Sheet name" name="name" required defaultValue={sheet.name} />
        <Field label="Level or zone" name="level_zone" defaultValue={sheet.level_zone ?? ""} />
        <SelectField label="Trade" name="project_trade_id" placeholder="No trade" options={trades} defaultValue={sheet.project_trade_id ?? ""} />
        <SelectField label="Assigned to" name="assigned_to" placeholder="No one" options={people} defaultValue={sheet.assigned_to ?? ""} />
      </div>
      <div className="sm:w-48">
        <SubmitButton pendingText="Saving…">Save details</SubmitButton>
      </div>
    </form>
  );
}

export function SectionEditBar({
  projectId,
  sheetId,
  section,
  isFirst,
  isLast,
}: {
  projectId: string;
  sheetId: string;
  section: QaSection;
  isFirst: boolean;
  isLast: boolean;
}) {
  const { pending, result, run } = useRun();
  const [title, setTitle] = useState(section.title);
  const [adding, setAdding] = useState(false);
  return (
    <div className="space-y-3 border-b border-slate-200 bg-amber-50/50 px-4 py-3">
      <div className="flex flex-wrap items-center gap-2">
        <input
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          aria-label="Section title"
          className="min-w-0 flex-1 rounded-lg border border-slate-300 bg-white px-3 py-2 text-base"
        />
        {title !== section.title && (
          <button type="button" disabled={pending} onClick={() => run(() => renameSection(projectId, section.id, title))} className={smallButton}>
            Rename
          </button>
        )}
        <button type="button" aria-label="Move section up" disabled={pending || isFirst} onClick={() => run(() => moveSection(projectId, sheetId, section.id, -1))} className={smallButton}>
          ↑
        </button>
        <button type="button" aria-label="Move section down" disabled={pending || isLast} onClick={() => run(() => moveSection(projectId, sheetId, section.id, 1))} className={smallButton}>
          ↓
        </button>
        <button
          type="button"
          disabled={pending}
          onClick={() => {
            if (window.confirm(`Remove "${section.title}" and its items? They stay in the history.`)) {
              run(() => removeSection(projectId, section.id));
            }
          }}
          className={`${smallButton} text-red-700`}
        >
          Remove section
        </button>
      </div>
      <Result result={result} />
      {adding ? (
        <ItemForm
          submitLabel="Add item"
          onCancel={() => setAdding(false)}
          onSubmit={(fields) => addItem(projectId, sheetId, section.id, fields)}
          onDone={() => setAdding(false)}
        />
      ) : (
        <button type="button" onClick={() => setAdding(true)} className="text-sm font-medium text-teal-700 underline">
          Add item to this section
        </button>
      )}
    </div>
  );
}

export function ItemEditControls({
  projectId,
  item,
  isFirst,
  isLast,
}: {
  projectId: string;
  sheetId: string;
  item: QaItem;
  isFirst: boolean;
  isLast: boolean;
}) {
  const { pending, result, run } = useRun();
  const [editingFields, setEditingFields] = useState(false);
  return (
    <div className="space-y-3 rounded-lg bg-amber-50 p-3">
      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={() => setEditingFields(!editingFields)} className={smallButton}>
          Edit item
        </button>
        <button type="button" aria-label="Move item up" disabled={pending || isFirst} onClick={() => run(() => moveItem(projectId, item.section_id, item.id, -1))} className={smallButton}>
          ↑
        </button>
        <button type="button" aria-label="Move item down" disabled={pending || isLast} onClick={() => run(() => moveItem(projectId, item.section_id, item.id, 1))} className={smallButton}>
          ↓
        </button>
        <button
          type="button"
          disabled={pending}
          onClick={() => {
            if (window.confirm(`Remove "${item.title}"? It stays in the history.`)) run(() => removeItem(projectId, item.id));
          }}
          className={`${smallButton} text-red-700`}
        >
          Remove item
        </button>
      </div>
      <Result result={result} />
      {editingFields && (
        <ItemForm
          initial={{
            title: item.title,
            requirement: item.requirement ?? "",
            source: item.source ?? "",
            is_hold_point: item.is_hold_point,
          }}
          submitLabel="Save item"
          onCancel={() => setEditingFields(false)}
          onSubmit={(fields) => editItem(projectId, item.id, fields)}
          onDone={() => setEditingFields(false)}
        />
      )}
    </div>
  );
}

function ItemForm({
  initial = { title: "", requirement: "", source: "", is_hold_point: false },
  submitLabel,
  onSubmit,
  onCancel,
  onDone,
}: {
  initial?: ItemFields;
  submitLabel: string;
  onSubmit: (fields: ItemFields) => Promise<FormState>;
  onCancel: () => void;
  onDone: () => void;
}) {
  const [fields, setFields] = useState(initial);
  const { pending, result, run } = useRun();
  const input = "block w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-base";
  return (
    <form
      className="grid gap-2 sm:grid-cols-2"
      onSubmit={(e) => {
        e.preventDefault();
        run(() => onSubmit(fields), onDone);
      }}
    >
      <input
        value={fields.title}
        onChange={(e) => setFields({ ...fields, title: e.target.value })}
        placeholder="What's checked"
        aria-label="What's checked"
        required
        className={`${input} sm:col-span-2`}
      />
      <input
        value={fields.requirement}
        onChange={(e) => setFields({ ...fields, requirement: e.target.value })}
        placeholder="Requirement"
        aria-label="Requirement"
        className={input}
      />
      <input
        value={fields.source}
        onChange={(e) => setFields({ ...fields, source: e.target.value })}
        placeholder="Source"
        aria-label="Source"
        className={input}
      />
      <label className="flex items-center gap-2 text-sm">
        <input
          type="checkbox"
          checked={fields.is_hold_point}
          onChange={(e) => setFields({ ...fields, is_hold_point: e.target.checked })}
          className="h-5 w-5 accent-teal-700"
        />
        Hold point
      </label>
      <div className="flex gap-2 sm:col-span-2">
        <button type="submit" disabled={pending} className="rounded-lg bg-teal-700 px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-60">
          {pending ? "Saving…" : submitLabel}
        </button>
        <button type="button" onClick={onCancel} className={smallButton}>
          Cancel
        </button>
      </div>
      <div className="sm:col-span-2">
        <Result result={result} />
      </div>
    </form>
  );
}

export function AddSectionForm({ projectId, sheetId }: { projectId: string; sheetId: string }) {
  const [title, setTitle] = useState("");
  const { pending, result, run } = useRun();
  return (
    <form
      className="flex flex-col gap-2 rounded-2xl border border-dashed border-slate-300 bg-white p-4 sm:flex-row"
      onSubmit={(e) => {
        e.preventDefault();
        run(() => addSection(projectId, sheetId, title), () => setTitle(""));
      }}
    >
      <input
        value={title}
        onChange={(e) => setTitle(e.target.value)}
        placeholder="New section title"
        aria-label="New section title"
        className="min-w-0 flex-1 rounded-lg border border-slate-300 px-3 py-2.5 text-base"
      />
      <button type="submit" disabled={pending || !title.trim()} className="rounded-lg bg-teal-700 px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50">
        Add section
      </button>
      <Result result={result} />
    </form>
  );
}
