"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { archiveSheet, deleteSheet, restoreSheet } from "./actions";

// The "⋯" menu on a sheet card and inside a sheet: Delete (only when nothing has
// been checked yet), Archive or Restore. Only shown to the sheet's creator and
// company admins; the database checks the same rules.
export function SheetMenu({
  projectId,
  sheet,
  afterDelete = "refresh",
}: {
  projectId: string;
  sheet: { id: string; name: string; itemCount: number; hasProgress: boolean; archived: boolean };
  afterDelete?: "refresh" | "list";
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const menu = useRef<HTMLDivElement>(null);

  // Close when tapping elsewhere.
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => {
      if (!menu.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("click", close);
    return () => document.removeEventListener("click", close);
  }, [open]);

  function run(action: () => Promise<{ error?: string }>, after?: () => void) {
    setOpen(false);
    startTransition(async () => {
      const res = await action();
      setError(res.error ?? null);
      if (!res.error) {
        after?.();
        router.refresh();
      }
    });
  }

  const items = `${sheet.itemCount} ${sheet.itemCount === 1 ? "item" : "items"}`;

  return (
    <div ref={menu} className="relative">
      <button
        type="button"
        aria-label={`More for ${sheet.name}`}
        aria-expanded={open}
        aria-haspopup="menu"
        disabled={pending}
        onClick={() => setOpen(!open)}
        className="rounded-lg px-3 py-1.5 text-lg leading-none text-slate-600 hover:bg-slate-100"
      >
        ⋯
      </button>
      {open && (
        <div role="menu" className="absolute right-0 top-full z-20 mt-1 w-52 overflow-hidden rounded-lg bg-white text-sm shadow-lg ring-1 ring-slate-200">
          {sheet.archived ? (
            <button type="button" role="menuitem" onClick={() => run(() => restoreSheet(projectId, sheet.id))} className="block w-full px-4 py-3 text-left hover:bg-slate-50">
              Restore sheet
            </button>
          ) : (
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                if (window.confirm(`Archive '${sheet.name}'? It'll be hidden from the list and kept read-only, with its history. You can restore it from Archived.`)) {
                  run(() => archiveSheet(projectId, sheet.id));
                }
              }}
              className="block w-full px-4 py-3 text-left hover:bg-slate-50"
            >
              Archive sheet
            </button>
          )}
          {!sheet.hasProgress && (
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                if (window.confirm(`Delete '${sheet.name}'? This sheet has ${items}. This can't be undone.`)) {
                  run(
                    () => deleteSheet(projectId, sheet.id),
                    () => afterDelete === "list" && router.replace(`/projects/${projectId}/sheets`),
                  );
                }
              }}
              className="block w-full border-t border-slate-100 px-4 py-3 text-left text-red-700 hover:bg-red-50"
            >
              Delete sheet
            </button>
          )}
        </div>
      )}
      {error && (
        <p role="alert" className="absolute right-0 top-full z-10 mt-1 w-64 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800 ring-1 ring-red-200">
          {error}
        </p>
      )}
    </div>
  );
}
