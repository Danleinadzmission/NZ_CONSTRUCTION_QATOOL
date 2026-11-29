"use client";

import Link from "next/link";
import { useState } from "react";
import { FailBadge, HoldPointBadge, StatusPill } from "@/components/qa/badges";
import type { QaStatus } from "@/lib/types";

export type GroupRow = {
  id: string;
  title: string;
  status: QaStatus;
  is_hold_point: boolean;
  assignee: string | null;
  fails: string | null; // "Failed 4 Dec, resolved 5 Dec"
  overdue: boolean;
};

export type Group = { sheetId: string; name: string; level: string | null; fails: number; items: GroupRow[] };

// Open items grouped under their sheet, in drop-down headers like the sheet page.
// All start open; tapping a header folds it away. Tapping an item opens it on its sheet.
export function OpenItemGroups({ projectId, groups }: { projectId: string; groups: Group[] }) {
  const [closed, setClosed] = useState<Set<string>>(new Set());
  const toggle = (id: string) =>
    setClosed((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  return (
    <div className="space-y-3">
      {groups.map((group) => {
        const open = !closed.has(group.sheetId);
        return (
          <section key={group.sheetId} className="overflow-hidden rounded-2xl bg-white shadow-sm ring-1 ring-slate-200">
            <h3>
              <button
                type="button"
                onClick={() => toggle(group.sheetId)}
                aria-expanded={open}
                className="flex w-full items-center gap-3 px-4 py-4 text-left hover:bg-slate-50"
              >
                <span aria-hidden className={`text-slate-400 transition-transform ${open ? "rotate-90" : ""}`}>▶</span>
                <span className="min-w-0 flex-1">
                  <span className="block font-semibold">{group.name}</span>
                  {group.level && <span className="block text-sm font-normal text-slate-600">{group.level}</span>}
                </span>
                <FailBadge count={group.fails} />
                <span className="whitespace-nowrap text-sm text-slate-600">{group.items.length} open</span>
              </button>
            </h3>
            {open && (
              <ul className="divide-y divide-slate-100 border-t border-slate-200">
                {group.items.map((item) => (
                  <li key={item.id}>
                    <Link
                      href={`/projects/${projectId}/sheets/${group.sheetId}?item=${item.id}`}
                      className="flex flex-col gap-1 px-4 py-3 hover:bg-slate-50 sm:flex-row sm:items-center sm:gap-4"
                    >
                      <div className="min-w-0 flex-1">
                        <p className="font-medium">
                          {item.title}
                          {item.is_hold_point && <HoldPointBadge />}
                        </p>
                        {(item.fails || item.overdue) && (
                          <p className="text-sm text-slate-600">
                            {item.fails && <span className="text-xs text-slate-500">{item.fails}</span>}
                            {item.overdue && <span className="ml-2 text-xs font-medium text-red-800">Overdue</span>}
                          </p>
                        )}
                      </div>
                      <span className="flex items-center justify-between gap-3 sm:justify-end">
                        <span className="text-sm text-slate-600">{item.assignee ?? "Not assigned"}</span>
                        <StatusPill status={item.status} />
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </section>
        );
      })}
    </div>
  );
}
