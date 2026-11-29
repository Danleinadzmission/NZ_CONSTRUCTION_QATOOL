"use client";

import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";

type Option = { value: string; label: string };

export type FilterValues = {
  status: string;
  trade: string | null;
  level: string | null;
  person: string | null;
  mine: boolean;
  q: string;
};

// The filter bar on the QA sheets list and Open items: search, a "My …" switch,
// and Status, Trade, Level and Person drop-downs. Filters apply as soon as
// anything changes and live in the URL, so a filtered view can be bookmarked or
// shared. Search waits until typing stops.
export function FilterBar({
  values,
  defaultStatus,
  statusOptions,
  trades,
  levels,
  people,
  toggleLabel,
  searchLabel,
  searchPlaceholder,
  rememberToggle,
}: {
  values: FilterValues;
  defaultStatus: string;
  statusOptions: Option[];
  trades: Option[];
  levels: string[];
  people: Option[];
  toggleLabel: string; // "My sheets" or "My items"
  searchLabel: string;
  searchPlaceholder: string;
  // Saves the switch on the person's profile. When set, "off" is written to the
  // URL as mine=0, so it overrides a saved "on".
  rememberToggle?: (on: boolean) => Promise<void>;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const [pending, startTransition] = useTransition();
  const [q, setQ] = useState(values.q);
  // Flips straight away; the page catches up when the new list loads.
  const [mine, setMine] = useState(values.mine);
  const [lastMine, setLastMine] = useState(values.mine);
  if (values.mine !== lastMine) {
    setLastMine(values.mine);
    setMine(values.mine);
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
  const filtered = values.status !== defaultStatus || values.trade || values.level || values.person || values.mine || values.q;

  return (
    <div className="space-y-2" aria-busy={pending}>
      <div className="flex flex-wrap items-center gap-2">
        <label className="min-w-0 flex-1 basis-full sm:basis-64">
          <span className="sr-only">{searchLabel}</span>
          <input
            type="search"
            value={q}
            onChange={(e) => {
              const value = e.target.value;
              setQ(value);
              if (typing.current) clearTimeout(typing.current);
              typing.current = setTimeout(() => apply({ q: value.trim() || null }), 300);
            }}
            placeholder={searchPlaceholder}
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
              rememberToggle?.(on);
              apply({ mine: on ? "1" : rememberToggle ? "0" : null });
            }}
            className="h-4 w-4 accent-teal-700"
          />
          {toggleLabel}
        </label>
      </div>
      {/* Two to a row on a phone, all in a row on a laptop. */}
      <div className="grid grid-cols-2 items-center gap-2 sm:flex sm:flex-wrap">
        <select
          value={values.status}
          onChange={(e) => apply({ status: e.target.value === defaultStatus ? null : e.target.value })}
          aria-label="Status"
          className={select}
        >
          {statusOptions.map((f) => (
            <option key={f.value} value={f.value}>{f.label}</option>
          ))}
        </select>
        <select value={values.trade ?? ""} onChange={(e) => apply({ trade: e.target.value || null })} aria-label="Trade" className={select}>
          <option value="">Any trade</option>
          {trades.map((t) => (
            <option key={t.value} value={t.value}>{t.label}</option>
          ))}
        </select>
        <select value={values.level ?? ""} onChange={(e) => apply({ level: e.target.value || null })} aria-label="Level or zone" className={select}>
          <option value="">Any level</option>
          {levels.map((l) => (
            <option key={l} value={l}>{l}</option>
          ))}
        </select>
        <select value={values.person ?? ""} onChange={(e) => apply({ person: e.target.value || null })} aria-label="Assigned to" className={select}>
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
              if (values.mine) rememberToggle?.(false);
              startTransition(() => router.replace(rememberToggle ? `${pathname}?mine=0` : pathname, { scroll: false }));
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
