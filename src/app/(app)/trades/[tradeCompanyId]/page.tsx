import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getAdminCompanies } from "@/lib/data";
import { createClient } from "@/lib/supabase/server";
import type { TradeCompany } from "@/lib/types";
import { updateTradeCompany } from "../actions";
import { TradeCompanyForm } from "../TradeCompanyForm";

export const metadata = { title: "Edit trade company" };

export default async function EditTradeCompanyPage({ params }: PageProps<"/trades/[tradeCompanyId]">) {
  const { tradeCompanyId } = await params;
  const admin = await getAdminCompanies();
  if (admin.length === 0) redirect("/trades");

  const supabase = await createClient();
  const { data } = await supabase
    .from("trade_companies")
    .select("id, trade, company_name, contact_name, email, mobile, extra_emails, notes, archived_at")
    .eq("id", tradeCompanyId)
    .maybeSingle();
  if (!data) notFound();
  const entry = data as TradeCompany;

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <div>
        <Link href="/trades" className="text-sm text-teal-700 underline">Trade directory</Link>
        <h1 className="mt-2 text-2xl font-semibold">{entry.company_name}</h1>
      </div>
      <div className="rounded-2xl bg-white p-5 shadow-sm ring-1 ring-slate-200 sm:p-6">
        <TradeCompanyForm action={updateTradeCompany.bind(null, entry.id)} entry={entry} />
      </div>
    </div>
  );
}
