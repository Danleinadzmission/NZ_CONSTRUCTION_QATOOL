"use client";

import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { SHEET_STATUS_FILTERS, type SheetFilters as Filters } from "@/lib/qa/sheet-filters";
import { saveMySheetsChoice } from "./actions";

type Option = { value: string; label: string };

// Filters apply as soon as anything changes, and live in the URL so a filtered
// view can be bookmarked or shared. Search waits until typing stops.
export function SheetFilters({
  filters,
  trades,
  levels,
  people,
}: {
  filters: Filters;
  trades: Option[];
  levels: string[];
  people: Option[];
}) {
  const router = useRouter();
  const pathname = usePathname();
  const [pending, startTransition] = useTransition();
  const [q, setQ] = useState(filters.q);
  // Flips straight away; the page catches up when the new list loads.
  const [mine, setMine] = useState(filters.mine);
  const [lastMine, setLastMine] = useState(filters.mine);
  if (filters.mine !== lastMine) {
    setLastMine(filters.mine);
    setMine(filters.mine);
  }
  const typing = useRef<ReturnType<typeof setTimeout> | null>(null);

  function apply(changes: Record<string, string | null>) {
    // Start from the address bar as it is now: a delayed search mustn't undo a
    // filter picked while it was waiting.
    const next = new URLSearchParams(window.location.search);
    for (const [key, value] of Object.entries(changes)) {
      if (value) next.set(key, value);
      else next.delete(key);
    }
    const query = next.toString();
    startTransition(() => router.replace(query ? `${pathname}?${query}` : pathname, { scroll: false }));
  }

  useEffect(() => () => {
    if (typing.current) clearTimeout(typing.current);
  }, []);

  // Long trade names mustn't push the page wider than a phone screen.
  const select = "w-full min-w-0 rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm sm:w-auto sm:max-w-xs";
  const filtered = filters.status !== "active" || filters.trade || filters.level || filters.person || filters.mine || filters.q;

  return (
    <div className="space-y-2" aria-busy={pending}>
      <div className="flex flex-wrap items-center gap-2">
        <label className="min-w-0 flex-1 basis-full sm:basis-64">
          <span className="sr-only">Search sheets</span>
          <input
            type="search"
            value={q}
            onChange={(e) => {
              const value = e.target.value;
              setQ(value);
              if (typing.current) clearTimeout(typing.current);
              typing.current = setTimeout(() => apply({ q: value.trim() || null }), 300);
            }}
            placeholder="Search sheet, trade, company, level or person"
            className="block w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-base sm:text-sm"
          />
        </label>
        <label className="flex items-center gap-2 rounded-full border border-slate-300 bg-white px-3 py-2 text-sm">
          <input
            type="checkbox"
            role="switch"
            checked={mine}
            onChange={(e) => {
              const on = e.target.checked;
              setMine(on);
              saveMySheetsChoice(on);
              apply({ mine: on ? "1" : "0" });
            }}
            className="h-4 w-4 accent-teal-700"
          />
          My sheets
        </label>
      </div>
      {/* Two to a row on a phone, all in a row on a laptop. */}
      <div className="grid grid-cols-2 items-center gap-2 sm:flex sm:flex-wrap">
        <select value={filters.status} onChange={(e) => apply({ status: e.target.value === "active" ? null : e.target.value })} aria-label="Status" className={select}>
          {SHEET_STATUS_FILTERS.map((f) => (
            <option key={f.value} value={f.value}>{f.label}</option>
          ))}
        </select>
        <select value={filters.trade ?? ""} onChange={(e) => apply({ trade: e.target.value || null })} aria-label="Trade" className={select}>
          <option value="">Any trade</option>
          {trades.map((t) => (
            <option key={t.value} value={t.value}>{t.label}</option>
          ))}
        </select>
        <select value={filters.level ?? ""} onChange={(e) => apply({ level: e.target.value || null })} aria-label="Level or zone" className={select}>
          <option value="">Any level</option>
          {levels.map((l) => (
            <option key={l} value={l}>{l}</option>
          ))}
        </select>
        <select value={filters.person ?? ""} onChange={(e) => apply({ person: e.target.value || null })} aria-label="Assigned to" className={select}>
          <option value="">Any person</option>
          {people.map((p) => (
            <option key={p.value} value={p.value}>{p.label}</option>
          ))}
        </select>
        {filtered && (
          <button
            type="button"
            onClick={() => {
              setQ("");
              if (filters.mine) saveMySheetsChoice(false);
              startTransition(() => router.replace(`${pathname}?mine=0`, { scroll: false }));
            }}
            className="px-2 text-sm text-teal-700 underline"
          >
            Clear
          </button>
        )}
        {pending && <span className="text-sm text-slate-500">Updating…</span>}
      </div>
    </div>
  );
}
