"use client";

import Link from "next/link";
import { useActionState } from "react";
import { Field, FormMessage, SubmitButton } from "@/components/form";
import { logIn } from "../actions";

export function LoginForm({ next }: { next?: string }) {
  const [state, formAction] = useActionState(logIn, {});
  return (
    <form action={formAction} className="space-y-4">
      <FormMessage state={state} />
      {next && <input type="hidden" name="next" value={next} />}
      <Field label="Email" name="email" type="email" autoComplete="email" required />
      <Field label="Password" name="password" type="password" autoComplete="current-password" required />
      <div className="text-right">
        <Link href="/forgot-password" className="text-sm text-teal-700 underline">
          Forgot password?
        </Link>
      </div>
      <SubmitButton pendingText="Logging in…">Log in</SubmitButton>
    </form>
  );
}
