import Link from "next/link";
import { redirect } from "next/navigation";
import { getAdminCompanies } from "@/lib/data";
import { createTradeCompany } from "../actions";
import { TradeCompanyForm } from "../TradeCompanyForm";

export const metadata = { title: "Add to trade directory" };

export default async function NewTradeCompanyPage() {
  const [company] = await getAdminCompanies();
  if (!company) redirect("/trades");
  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <div>
        <Link href="/trades" className="text-sm text-teal-700 underline">Trade directory</Link>
        <h1 className="mt-2 text-2xl font-semibold">Add company</h1>
      </div>
      <div className="rounded-2xl bg-white p-5 shadow-sm ring-1 ring-slate-200 sm:p-6">
        <TradeCompanyForm action={createTradeCompany.bind(null, company.companyId)} />
      </div>
    </div>
  );
}
