import type { Metadata } from "next";
import Link from "next/link";
import { formatNzDate } from "@/lib/format";
import { createClient } from "@/lib/supabase/server";

// The read-only list a trade gets by email: only that send's defects, no login
// needed. shared_defect_list checks the token and that it hasn't expired.

export const metadata: Metadata = { title: "Defect list", robots: { index: false, follow: false }, referrer: "no-referrer" };

type SharedPhoto = { id: string; marked: boolean; purpose: "logged" | "fix" | "qa" };
type SharedDefect = {
  id: string;
  number: number;
  description: string;
  level: string | null;
  zone: string | null;
  priority: "low" | "normal" | "high";
  due_date: string | null;
  status: "open" | "fixed" | "closed";
  overdue: boolean;
  photos: SharedPhoto[];
};
type SharedList = {
  company_name: string;
  project_name: string;
  trade: string;
  trade_company: string;
  sent_at: string;
  expires_at: string;
  open_only: boolean;
  defects: SharedDefect[];
};

const STATUS = {
  open: { label: "Open", style: "bg-red-100 text-red-800" },
  fixed: { label: "Fixed, awaiting check", style: "bg-amber-100 text-amber-900" },
  closed: { label: "Closed", style: "bg-teal-100 text-teal-900" },
};

export default async function SharedDefectListPage({ params }: PageProps<"/shared/defects/[token]">) {
  const { token } = await params;
  const supabase = await createClient();
  const { data } = await supabase.rpc("shared_defect_list", { link_token: token });
  const list = data as SharedList | null;

  if (!list) {
    return (
      <main className="mx-auto max-w-xl px-4 py-16 text-center">
        <p className="text-2xl font-bold text-teal-800">Site QA</p>
        <h1 className="mt-6 text-xl font-semibold">This link has expired</h1>
        <p className="mt-2 text-slate-600">Defect list links work for 30 days. Ask the site team for a new one.</p>
      </main>
    );
  }

  const photo = (id: string, variant: "thumb" | "full") => `/api/shared/defects/${token}/photos/${id}/${variant}`;
  const open = list.defects.filter((d) => d.status === "open").length;

  return (
    <main className="mx-auto max-w-3xl space-y-6 px-4 py-8">
      <header>
        <p className="text-lg font-bold text-teal-800">{list.company_name}</p>
        <p className="text-xs text-slate-500">via Site QA</p>
        <h1 className="mt-4 text-2xl font-semibold">Defects for {list.trade_company}</h1>
        <p className="text-slate-600">
          {list.project_name} · {list.trade} · {open} open
        </p>
        <p className="mt-1 text-sm text-slate-500">
          Sent {formatNzDate(new Date(list.sent_at))}. This link works until {formatNzDate(new Date(list.expires_at))}.
        </p>
      </header>

      {list.defects.length === 0 ? (
        <p className="rounded-2xl bg-white p-6 text-center text-slate-600 ring-1 ring-slate-200">Nothing on this list any more.</p>
      ) : (
        <ul className="space-y-4">
          {list.defects.map((d) => (
            <li key={d.id} className="rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <h2 className="font-semibold">
                  <span className="text-slate-500">#{d.number}</span> {d.description}
                </h2>
                <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${STATUS[d.status].style}`}>{STATUS[d.status].label}</span>
              </div>
              <p className="mt-1 text-sm text-slate-600">
                {[d.level, d.zone].filter(Boolean).join(" · ") || "Location not given"} ·{" "}
                {d.priority === "high" ? <strong className="text-red-700">High priority</strong> : `${d.priority === "low" ? "Low" : "Normal"} priority`}
              </p>
              {d.due_date && (
                <p className={`text-sm ${d.overdue ? "font-semibold text-red-700" : "text-slate-600"}`}>
                  {d.overdue ? "Overdue, was due" : "Due"} {formatNzDate(d.due_date)}
                </p>
              )}
              {d.photos.length > 0 && (
                <ul className="mt-3 flex gap-2 overflow-x-auto">
                  {d.photos.map((p) => (
                    <li key={p.id} className="relative shrink-0">
                      <a href={photo(p.id, "full")} target="_blank" rel="noreferrer">
                        {/* eslint-disable-next-line @next/next/no-img-element -- private photos come from our own API */}
                        <img src={photo(p.id, "thumb")} alt={`Photo of defect ${d.number}`} className="h-28 w-28 rounded-lg object-cover" />
                      </a>
                      {p.purpose === "fix" && <span className="absolute left-1 top-1 rounded bg-teal-800 px-1.5 text-[10px] font-semibold text-white">Fix</span>}
                    </li>
                  ))}
                </ul>
              )}
            </li>
          ))}
        </ul>
      )}

      <footer className="border-t border-slate-200 pt-4 text-sm text-slate-600">
        <p>This page shows only your list. If you have a Site QA login, you can mark defects fixed with a photo.</p>
        <Link href="/login" className="mt-1 inline-block text-teal-700 underline">
          Log in
        </Link>
      </footer>
    </main>
  );
}
