"use client";

import { useActionState, useState } from "react";
import { Field, FormMessage, SelectField, SubmitButton } from "@/components/form";
import { addMembers, inviteToProject } from "./actions";

type Option = { value: string; label: string };
type Person = { id: string; name: string; email: string };

// Searchable list of company members who aren't on the project yet.
export function AddMembersForm({
  projectId,
  people,
  roleOptions,
}: {
  projectId: string;
  people: Person[];
  roleOptions: Option[];
}) {
  const [state, formAction] = useActionState(addMembers.bind(null, projectId), {});
  const [search, setSearch] = useState("");
  const q = search.trim().toLowerCase();
  const shown = people.filter((p) => !q || p.name.toLowerCase().includes(q) || p.email.toLowerCase().includes(q));

  if (people.length === 0) {
    return <p className="text-sm text-slate-500">Everyone in your company is already on this project.</p>;
  }

  return (
    <form action={formAction} className="space-y-4">
      <FormMessage state={state} />
      <input
        type="search"
        value={search}
        onChange={(e) => setSearch(e.target.value)}
        placeholder="Search by name or email"
        aria-label="Search people"
        className="block w-full rounded-lg border border-slate-300 px-3 py-3 text-base"
      />
      <ul className="max-h-64 divide-y divide-slate-100 overflow-y-auto rounded-lg border border-slate-200">
        {people.map((person) => (
          // Hidden rather than removed when filtered, so ticked people stay ticked.
          <li key={person.id} hidden={!shown.includes(person)}>
            <label className="flex items-center gap-3 px-3 py-3">
              <input type="checkbox" name="user_id" value={person.id} className="h-5 w-5 accent-teal-700" />
              <span className="min-w-0">
                <span className="block font-medium">{person.name}</span>
                <span className="block truncate text-sm text-slate-600">{person.email}</span>
              </span>
            </label>
          </li>
        ))}
        {shown.length === 0 && <li className="px-3 py-3 text-sm text-slate-500">No matches.</li>}
      </ul>
      <div className="grid gap-4 sm:grid-cols-[1fr_12rem] sm:items-end">
        <SelectField label="Project role" name="role" defaultValue="site_manager" options={roleOptions} />
        <SubmitButton pendingText="Adding…">Add to project</SubmitButton>
      </div>
    </form>
  );
}

export function InviteToProjectForm({
  projectId,
  companyId,
  roleOptions,
  tradeOptions,
}: {
  projectId: string;
  companyId: string;
  roleOptions: Option[];
  tradeOptions: Option[];
}) {
  const [state, formAction] = useActionState(inviteToProject.bind(null, projectId, companyId), {});
  const [role, setRole] = useState("subcontractor");
  return (
    <form action={formAction} className="space-y-4">
      <FormMessage state={state} />
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Email" name="email" type="email" required placeholder="name@company.co.nz" />
        <label className="block">
          <span className="mb-1 block text-sm font-medium text-slate-700">Project role</span>
          <select
            name="role"
            value={role}
            onChange={(e) => setRole(e.target.value)}
            className="block w-full rounded-lg border border-slate-300 bg-white px-3 py-3 text-base"
          >
            {roleOptions.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
        </label>
      </div>
      {role === "subcontractor" && (
        <SelectField
          label="Trade"
          name="project_trade_id"
          placeholder={tradeOptions.length ? "Choose their trade" : "Add trades on the Trades tab first"}
          options={tradeOptions}
        />
      )}
      <div className="sm:w-48">
        <SubmitButton pendingText="Sending…">Send invite</SubmitButton>
      </div>
    </form>
  );
}
