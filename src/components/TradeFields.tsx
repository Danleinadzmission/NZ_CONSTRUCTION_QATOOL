import { Field } from "@/components/form";
import { COMMON_TRADES } from "@/lib/format";
import type { TradeCompany } from "@/lib/types";

// The directory fields, used by the directory form and "New company" on a project.
export function TradeFields({ entry }: { entry?: TradeCompany }) {
  return (
    <div className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="block">
          <span className="mb-1 block text-sm font-medium text-slate-700">Trade</span>
          <input
            name="trade"
            list="common-trades"
            required
            defaultValue={entry?.trade}
            placeholder="e.g. Electrician"
            className="block w-full rounded-lg border border-slate-300 bg-white px-3 py-3 text-base"
          />
          <datalist id="common-trades">
            {COMMON_TRADES.map((trade) => (
              <option key={trade} value={trade} />
            ))}
          </datalist>
        </label>
        <Field label="Company name" name="company_name" required defaultValue={entry?.company_name} />
      </div>
      <div className="grid gap-4 sm:grid-cols-3">
        <Field label="Main contact" name="contact_name" defaultValue={entry?.contact_name ?? undefined} />
        <Field label="Email" name="email" type="email" defaultValue={entry?.email ?? undefined} hint="Gets per-trade lists." />
        <Field label="Mobile" name="mobile" type="tel" defaultValue={entry?.mobile ?? undefined} hint="For text reminders." />
      </div>
      <Field
        label="Extra recipient emails"
        name="extra_emails"
        defaultValue={entry?.extra_emails.join(", ")}
        hint="Optional. Separate with commas."
      />
      <label className="block">
        <span className="mb-1 block text-sm font-medium text-slate-700">Notes</span>
        <textarea
          name="notes"
          rows={2}
          defaultValue={entry?.notes ?? undefined}
          className="block w-full rounded-lg border border-slate-300 bg-white px-3 py-3 text-base"
        />
      </label>
    </div>
  );
}
