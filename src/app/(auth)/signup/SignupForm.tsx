"use client";

import { useActionState } from "react";
import { Field, FormMessage, SelectField, SubmitButton } from "@/components/form";
import { NZ_REGIONS } from "@/lib/format";
import { signUp } from "../actions";

export function SignupForm() {
  const [state, formAction] = useActionState(signUp, {});
  return (
    <form action={formAction} className="space-y-4">
      <FormMessage state={state} />
      <Field label="Full name" name="full_name" autoComplete="name" required />
      <Field label="Mobile" name="mobile" type="tel" autoComplete="tel" placeholder="021 123 4567" hint="Used later for text reminders." />
      <Field label="Company name" name="company_name" autoComplete="organization" required />
      <SelectField
        label="Region"
        name="region"
        placeholder="Choose a region"
        options={NZ_REGIONS.map((r) => ({ value: r, label: r }))}
      />
      <Field label="Email" name="email" type="email" autoComplete="email" required />
      <Field label="Password" name="password" type="password" autoComplete="new-password" required hint="At least 8 characters." />
      <SubmitButton pendingText="Creating account…">Create account</SubmitButton>
    </form>
  );
}
