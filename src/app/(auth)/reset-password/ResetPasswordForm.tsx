"use client";

import { useActionState } from "react";
import { Field, FormMessage, SubmitButton } from "@/components/form";
import { updatePassword } from "../actions";

export function ResetPasswordForm() {
  const [state, formAction] = useActionState(updatePassword, {});
  return (
    <form action={formAction} className="space-y-4">
      <FormMessage state={state} />
      <Field label="New password" name="password" type="password" autoComplete="new-password" required hint="At least 8 characters." />
      <Field label="Confirm new password" name="confirm_password" type="password" autoComplete="new-password" required />
      <SubmitButton pendingText="Saving…">Save password</SubmitButton>
    </form>
  );
}
