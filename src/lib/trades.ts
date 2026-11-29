import { normaliseEmail } from "./invite-status";

// Reads a list of emails typed with commas, spaces or new lines.
// Returns the valid ones (lower-case, no duplicates) and any that aren't valid.
export function parseEmailList(value: string): { emails: string[]; invalid: string[] } {
  const emails: string[] = [];
  const invalid: string[] = [];
  for (const part of value.split(/[\s,;]+/)) {
    if (!part) continue;
    const email = normaliseEmail(part);
    if (!email) invalid.push(part);
    else if (!emails.includes(email)) emails.push(email);
  }
  return { emails, invalid };
}

// Search helper for the trade directory and pickers: matches trade, company or contact.
export function matchesTradeSearch(
  entry: { trade: string; company_name: string; contact_name: string | null },
  query: string,
): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  return [entry.trade, entry.company_name, entry.contact_name ?? ""].some((field) => field.toLowerCase().includes(q));
}
