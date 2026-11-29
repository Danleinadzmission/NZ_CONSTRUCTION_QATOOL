"use client";

import Link from "next/link";
import { useActionState, useState } from "react";
import { FormMessage, SubmitButton } from "@/components/form";
import { COMPANY_ROLE_LABELS } from "@/lib/format";
import { inviteTeam } from "./actions";

export function InviteTeamForm({ companyId }: { companyId: string }) {
  const [state, formAction] = useActionState(inviteTeam.bind(null, companyId), {});
  const [rows, setRows] = useState(3);

  return (
    <form action={formAction} className="space-y-4">
      <FormMessage state={state} />
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="grid gap-2 sm:grid-cols-[1fr_11rem_auto] sm:items-center">
          <input
            name="email"
            type="email"
            placeholder="name@company.co.nz"
            aria-label={`Email ${i + 1}`}
            className="rounded-lg border border-slate-300 px-3 py-3 text-base"
          />
          <select name="role" defaultValue="member" aria-label={`Role ${i + 1}`} className="rounded-lg border border-slate-300 px-3 py-3 text-base">
            {(["member", "moderator", "admin"] as const).map((role) => (
              <option key={role} value={role}>
                {COMPANY_ROLE_LABELS[role]}
              </option>
            ))}
          </select>
          <label className="flex items-center gap-2 text-sm text-slate-700">
            <input type="checkbox" name="can_author_row" value={i} className="h-5 w-5" />
            Authoring rights
          </label>
        </div>
      ))}
      <button type="button" onClick={() => setRows(rows + 1)} className="text-sm font-medium text-teal-700 underline">
        Add another
      </button>
      <SubmitButton pendingText="Sending…">Send invites</SubmitButton>
      {state.message && (
        <Link href="/projects" className="block text-center text-sm font-medium text-teal-700 underline">
          Go to projects
        </Link>
      )}
    </form>
  );
}
