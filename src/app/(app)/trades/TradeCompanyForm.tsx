"use client";

import { useActionState } from "react";
import { FormMessage, SubmitButton } from "@/components/form";
import { TradeFields } from "@/components/TradeFields";
import type { FormState, TradeCompany } from "@/lib/types";

type Props = {
  action: (prev: FormState, formData: FormData) => Promise<FormState>;
  entry?: TradeCompany;
};

export function TradeCompanyForm({ action, entry }: Props) {
  const [state, formAction] = useActionState(action, {});
  return (
    <form action={formAction} className="space-y-4">
      <FormMessage state={state} />
      <TradeFields entry={entry} />
      <div className="sm:w-48">
        <SubmitButton pendingText="Saving…">{entry ? "Save changes" : "Add company"}</SubmitButton>
      </div>
    </form>
  );
}
