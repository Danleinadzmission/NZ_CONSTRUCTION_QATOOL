import { normaliseEmail } from "./invite-status";
import { parseEmailList } from "./trades";

function text(formData: FormData, key: string): string | null {
  const value = formData.get(key);
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed === "" ? null : trimmed;
}

export type TradeFields = {
  trade: string;
  company_name: string;
  contact_name: string | null;
  email: string | null;
  mobile: string | null;
  extra_emails: string[];
  notes: string | null;
};

// Reads and checks the directory form. Shared with "New company" on a project's Trades tab.
export function readTradeFields(formData: FormData): { fields?: TradeFields; error?: string } {
  const trade = text(formData, "trade");
  const companyName = text(formData, "company_name");
  if (!trade || !companyName) return { error: "Enter the trade and company name." };

  const rawEmail = text(formData, "email");
  const email = rawEmail ? normaliseEmail(rawEmail) : null;
  if (rawEmail && !email) return { error: "The contact email doesn't look right." };

  const extras = parseEmailList(text(formData, "extra_emails") ?? "");
  if (extras.invalid.length) return { error: `These extra emails don't look right: ${extras.invalid.join(", ")}` };

  return {
    fields: {
      trade,
      company_name: companyName,
      contact_name: text(formData, "contact_name"),
      email,
      mobile: text(formData, "mobile"),
      extra_emails: extras.emails,
      notes: text(formData, "notes"),
    },
  };
}
