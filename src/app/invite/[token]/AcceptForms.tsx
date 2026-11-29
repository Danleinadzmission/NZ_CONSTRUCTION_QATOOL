"use client";

import { useActionState } from "react";
import { Field, FormMessage, SubmitButton } from "@/components/form";
import { acceptAsExistingUser, acceptAsNewUser } from "./actions";

export function AcceptNewForm({ token, email }: { token: string; email: string }) {
  const [state, formAction] = useActionState(acceptAsNewUser.bind(null, token), {});
  return (
    <form action={formAction} className="space-y-4">
      <FormMessage state={state} />
      <p className="text-sm text-slate-600">
        Set up your account for <strong>{email}</strong>.
      </p>
      <Field label="Full name" name="full_name" autoComplete="name" required />
      <Field label="Mobile" name="mobile" type="tel" autoComplete="tel" placeholder="021 123 4567" hint="Used later for text reminders." />
      <Field label="Password" name="password" type="password" autoComplete="new-password" required hint="At least 8 characters." />
      <SubmitButton pendingText="Accepting…">Accept invite</SubmitButton>
    </form>
  );
}

export function AcceptExistingForm({ token }: { token: string }) {
  const [state, formAction] = useActionState(acceptAsExistingUser.bind(null, token), {});
  return (
    <form action={formAction} className="space-y-4">
      <FormMessage state={state} />
      <SubmitButton pendingText="Accepting…">Accept invite</SubmitButton>
    </form>
  );
}
