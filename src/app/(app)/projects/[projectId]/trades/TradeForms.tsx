"use client";

import { useActionState, useState } from "react";
import { Field, FormMessage, SubmitButton } from "@/components/form";
import { TradeFields } from "@/components/TradeFields";
import { matchesTradeSearch } from "@/lib/trades";
import type { AppAccess } from "@/lib/types";
import { addNewTradeToProject, addProjectTrade, updateProjectTrade } from "./actions";

type DirectoryEntry = { id: string; trade: string; company_name: string; contact_name: string | null };

// "Add trade": pick from the directory, or (admins) add a new company.
export function AddTradeForms({
  projectId,
  companyId,
  directory,
  isAdmin,
}: {
  projectId: string;
  companyId: string;
  directory: DirectoryEntry[];
  isAdmin: boolean;
}) {
  const [mode, setMode] = useState<"closed" | "directory" | "new">("closed");

  if (mode === "closed") {
    return (
      <div className="flex flex-wrap gap-3">
        <button onClick={() => setMode("directory")} className="rounded-lg bg-teal-700 px-4 py-2.5 text-sm font-semibold text-white">
          Add trade
        </button>
        {isAdmin && (
          <button onClick={() => setMode("new")} className="rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm font-medium">
            New company
          </button>
        )}
      </div>
    );
  }

  return (
    <section className="rounded-2xl bg-white p-5 shadow-sm ring-1 ring-slate-200">
      <div className="mb-3 flex items-center justify-between">
        <h2 className="font-semibold">{mode === "directory" ? "Add trade from the directory" : "New company"}</h2>
        <button onClick={() => setMode("closed")} className="text-sm text-slate-600 underline">
          Close
        </button>
      </div>
      {mode === "directory" ? (
        <FromDirectoryForm projectId={projectId} directory={directory} />
      ) : (
        <NewCompanyForm projectId={projectId} companyId={companyId} />
      )}
    </section>
  );
}

function FromDirectoryForm({ projectId, directory }: { projectId: string; directory: DirectoryEntry[] }) {
  const [state, formAction] = useActionState(addProjectTrade.bind(null, projectId), {});
  const [search, setSearch] = useState("");
  const shown = directory.filter((entry) => matchesTradeSearch(entry, search));

  if (directory.length === 0) {
    return <p className="text-sm text-slate-600">The directory is empty. An admin can add companies to it.</p>;
  }

  return (
    <form action={formAction} className="space-y-4">
      <FormMessage state={state} />
      <input
        type="search"
        value={search}
        onChange={(e) => setSearch(e.target.value)}
        placeholder="Search trade, company or contact"
        aria-label="Search the directory"
        className="block w-full rounded-lg border border-slate-300 px-3 py-3 text-base"
      />
      <ul className="max-h-64 divide-y divide-slate-100 overflow-y-auto rounded-lg border border-slate-200">
        {directory.map((entry) => (
          <li key={entry.id} hidden={!shown.includes(entry)}>
            <label className="flex items-center gap-3 px-3 py-3">
              <input type="radio" name="trade_company_id" value={entry.id} required className="h-5 w-5 accent-teal-700" />
              <span>
                <span className="block text-xs font-medium uppercase tracking-wide text-teal-800">{entry.trade}</span>
                <span className="block font-medium">{entry.company_name}</span>
                {entry.contact_name && <span className="block text-sm text-slate-600">{entry.contact_name}</span>}
              </span>
            </label>
          </li>
        ))}
        {shown.length === 0 && <li className="px-3 py-3 text-sm text-slate-500">No matches.</li>}
      </ul>
      <Field label="Scope note" name="scope_note" placeholder="e.g. Levels 4–6" hint="Optional. Useful when a trade has more than one company." />
      <div className="sm:w-48">
        <SubmitButton pendingText="Adding…">Add to project</SubmitButton>
      </div>
    </form>
  );
}

function NewCompanyForm({ projectId, companyId }: { projectId: string; companyId: string }) {
  const [state, formAction] = useActionState(addNewTradeToProject.bind(null, projectId, companyId), {});
  return (
    <form action={formAction} className="space-y-4">
      <FormMessage state={state} />
      <TradeFields />
      <Field label="Scope note on this project" name="scope_note" placeholder="e.g. Levels 4–6" />
      <p className="text-xs text-slate-500">The company is also saved to your trade directory.</p>
      <div className="sm:w-56">
        <SubmitButton pendingText="Adding…">Add to project</SubmitButton>
      </div>
    </form>
  );
}

// Edit the scope note and app access for one trade entry.
export function EditTradeForm({
  projectId,
  tradeId,
  scopeNote,
  appAccess,
}: {
  projectId: string;
  tradeId: string;
  scopeNote: string | null;
  appAccess: AppAccess;
}) {
  const [open, setOpen] = useState(false);
  const [state, formAction] = useActionState(updateProjectTrade.bind(null, projectId, tradeId), {});

  if (!open) {
    return (
      <button onClick={() => setOpen(true)} className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-medium">
        Edit
      </button>
    );
  }

  return (
    <form action={formAction} className="w-full min-w-56 space-y-3 rounded-lg border border-slate-200 p-3">
      <FormMessage state={state} />
      <Field label="Scope note" name="scope_note" defaultValue={scopeNote ?? ""} />
      <fieldset>
        <legend className="mb-1 text-sm font-medium text-slate-700">App access</legend>
        <label className="mr-4 inline-flex items-center gap-2 text-sm">
          <input type="radio" name="app_access" value="email_only" defaultChecked={appAccess === "email_only"} /> Email only
        </label>
        <label className="inline-flex items-center gap-2 text-sm">
          <input type="radio" name="app_access" value="app" defaultChecked={appAccess === "app"} /> App
        </label>
      </fieldset>
      <div className="flex gap-2">
        <SubmitButton pendingText="Saving…">Save</SubmitButton>
        <button type="button" onClick={() => setOpen(false)} className="rounded-lg border border-slate-300 px-3 text-sm">
          Close
        </button>
      </div>
    </form>
  );
}
