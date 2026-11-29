"use client";

import { useActionState } from "react";
import { Field, FormMessage, SelectField, SubmitButton } from "@/components/form";
import { COMPANY_ROLE_LABELS } from "@/lib/format";
import { inviteToCompany } from "./actions";

export function InviteToCompanyForm({ companyId }: { companyId: string }) {
  const [state, formAction] = useActionState(inviteToCompany.bind(null, companyId), {});
  return (
    <form action={formAction} className="space-y-4">
      <FormMessage state={state} />
      <div className="grid gap-4 sm:grid-cols-[1fr_12rem]">
        <Field label="Email" name="email" type="email" required placeholder="name@company.co.nz" />
        <SelectField
          label="Company role"
          name="role"
          defaultValue="member"
          options={(["member", "moderator", "admin"] as const).map((r) => ({ value: r, label: COMPANY_ROLE_LABELS[r] }))}
        />
      </div>
      <label className="flex items-center gap-2 text-sm text-slate-700">
        <input type="checkbox" name="can_author" className="h-5 w-5 accent-teal-700" />
        Authoring rights (can create and edit templates)
      </label>
      <div className="sm:w-48">
        <SubmitButton pendingText="Sending…">Send invite</SubmitButton>
      </div>
    </form>
  );
}
