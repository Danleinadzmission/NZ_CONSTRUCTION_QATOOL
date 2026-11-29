import Link from "next/link";
import { redirect } from "next/navigation";
import { ActionButton } from "@/components/actions";
import { getMyMemberships } from "@/lib/data";
import { createClient } from "@/lib/supabase/server";
import { matchesTradeSearch } from "@/lib/trades";
import type { TradeCompany } from "@/lib/types";
import { setTradeArchived } from "./actions";

export const metadata = { title: "Trade directory" };

export default async function TradesPage({ searchParams }: PageProps<"/trades">) {
  const { q, archived } = await searchParams;
  const query = typeof q === "string" ? q : "";
  const showArchived = archived === "1";

  const [company] = await getMyMemberships();
  if (!company) redirect("/projects"); // guests don't see the directory
  const isAdmin = company.role === "admin";

  const supabase = await createClient();
  let request = supabase
    .from("trade_companies")
    .select("id, trade, company_name, contact_name, email, mobile, extra_emails, notes, archived_at")
    .eq("company_id", company.companyId)
    .order("trade")
    .order("company_name");
  if (!showArchived) request = request.is("archived_at", null);
  const { data } = await request;
  const entries = ((data ?? []) as TradeCompany[]).filter((entry) => matchesTradeSearch(entry, query));

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-4">
        <div>
          <p className="text-sm text-slate-500">{company.companyName}</p>
          <h1 className="text-2xl font-semibold">Trade directory</h1>
        </div>
        {isAdmin && (
          <Link href="/trades/new" className="rounded-lg bg-teal-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-teal-800">
            Add company
          </Link>
        )}
      </div>

      <form className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <input
          type="search"
          name="q"
          defaultValue={query}
          placeholder="Search trade, company or contact"
          aria-label="Search the directory"
          className="flex-1 rounded-lg border border-slate-300 bg-white px-3 py-3 text-base"
        />
        <label className="flex items-center gap-2 text-sm text-slate-700">
          <input type="checkbox" name="archived" value="1" defaultChecked={showArchived} className="h-5 w-5 accent-teal-700" />
          Show archived
        </label>
        <button className="rounded-lg border border-slate-300 bg-white px-4 py-3 text-sm font-medium">Search</button>
      </form>

      {entries.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-600">
          {query ? "No matches." : "No companies in the directory yet."}
        </p>
      ) : (
        <ul className="grid gap-3 lg:grid-cols-2">
          {entries.map((entry) => (
            <li
              key={entry.id}
              className={`rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200 ${entry.archived_at ? "opacity-60" : ""}`}
            >
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-xs font-medium uppercase tracking-wide text-teal-800">{entry.trade}</p>
                  <p className="font-semibold">{entry.company_name}</p>
                  {entry.archived_at && <p className="text-xs text-slate-500">Archived</p>}
                </div>
                {isAdmin && (
                  <div className="flex shrink-0 flex-wrap justify-end gap-2">
                    <Link href={`/trades/${entry.id}`} className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-medium">
                      Edit
                    </Link>
                    <ActionButton
                      label={entry.archived_at ? "Restore" : "Archive"}
                      action={setTradeArchived.bind(null, entry.id, !entry.archived_at)}
                    />
                  </div>
                )}
              </div>
              <dl className="mt-2 space-y-0.5 text-sm text-slate-700">
                {entry.contact_name && <dd>{entry.contact_name}</dd>}
                {entry.email && <dd className="truncate">{entry.email}</dd>}
                {entry.mobile && <dd>{entry.mobile}</dd>}
                {entry.extra_emails.length > 0 && (
                  <dd className="truncate text-slate-500">Also: {entry.extra_emails.join(", ")}</dd>
                )}
                {entry.notes && <dd className="text-slate-500">{entry.notes}</dd>}
              </dl>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
