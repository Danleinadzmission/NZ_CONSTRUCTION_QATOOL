"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { PhotoQueueProvider, usePhotoQueue } from "@/components/photos/PhotoQueue";
import type { Defect, DefectPhoto, DefectSend, DefectWalk } from "@/lib/defects/data";
import {
  DEFECT_PRIORITIES,
  DEFECT_PRIORITY_LABELS,
  DEFECT_STATUS_LABELS,
  DEFECT_STATUSES,
  type DefectFilters,
  type DefectRole,
  closedPercent,
  countDefects,
  isDefectOverdue,
  locationLabel,
  sendable,
  walkName,
} from "@/lib/defects/rules";
import { formatShortDateTime } from "@/lib/time/nz";
import type { FormState } from "@/lib/types";
import { endWalk, sendDefectLists, startWalk } from "./actions";
import { DefectStatusPill, OverdueBadge, PriorityBadge, dueText } from "./bits";
import { DefectDetail } from "./DefectDetail";
import { type FromItem, type LogStart, LogDefectFlow } from "./LogDefectFlow";

type Option = { value: string; label: string };

export type DefectsViewProps = {
  projectId: string;
  projectName: string;
  me: { id: string; name: string };
  role: DefectRole;
  defects: Defect[]; // every defect this person can see (for the tiles and By trade)
  shown: Defect[]; // after the filters
  photos: DefectPhoto[];
  walks: DefectWalk[];
  sends: DefectSend[];
  trades: Option[]; // the project's trade list
  tradeOrder: Option[]; // most used first, for the trade buttons
  sheets: Option[];
  levels: string[];
  zones: string[];
  view: "trade" | "all";
  filters: DefectFilters;
  filtered: boolean;
  today: string;
  initialDefectId: string | null;
  fromItem: FromItem | null;
};

// The upload queue covers the whole page, so "log another" never waits on weak signal.
export function DefectsView(props: DefectsViewProps) {
  return (
    <PhotoQueueProvider projectId={props.projectId} scope={`defects:${props.projectId}`} kind="defect" projectName={props.projectName} personName={props.me.name}>
      <DefectsPage {...props} />
    </PhotoQueueProvider>
  );
}

function DefectsPage(props: DefectsViewProps) {
  const { projectId, role, defects, today, view } = props;
  const router = useRouter();
  const camera = useRef<HTMLInputElement>(null);
  const [logging, setLogging] = useState<{ start: LogStart | null } | null>(props.fromItem ? { start: null } : null);
  const counts = countDefects(defects, today);
  const isStaff = role === "staff";
  const base = `/projects/${projectId}/defects`;
  const myWalk = props.walks.find((w) => w.started_by === props.me.id && !w.ended_at) ?? null;

  function openLog() {
    // Straight to the camera: the click has to come from the button itself.
    setLogging({ start: null });
    camera.current?.click();
  }

  const tiles = [
    { label: "Open", value: counts.open, href: `${base}?view=all&status=open`, tone: "text-red-800" },
    { label: "Fixed (awaiting check)", value: counts.fixed, href: `${base}?view=all&status=fixed`, tone: "text-amber-800" },
    { label: "Closed", value: counts.closed, href: `${base}?view=all&status=closed`, tone: "text-teal-800" },
    { label: "Overdue", value: counts.overdue, href: `${base}?view=all&status=overdue`, tone: "text-red-800" },
  ];

  return (
    <div className="space-y-4 pb-20 lg:pb-0">
      <input
        ref={camera}
        type="file"
        accept="image/*"
        capture="environment"
        hidden
        data-testid="defect-camera-input"
        onChange={(e) => {
          const files = Array.from(e.currentTarget.files ?? []);
          e.currentTarget.value = "";
          if (files.length) setLogging({ start: { files, source: "camera" } });
        }}
      />

      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-xl font-semibold">Defects</h2>
        {isStaff && (
          <button type="button" onClick={openLog} className="hidden rounded-lg bg-teal-700 px-4 py-2.5 text-sm font-semibold text-white lg:inline-block">
            + Log defect
          </button>
        )}
      </div>

      {isStaff && <WalkBar projectId={projectId} walk={myWalk} defects={defects} today={today} />}

      <ul className="grid grid-cols-2 gap-3 xl:grid-cols-4" aria-label="Defect totals">
        {tiles.map((t) => (
          <li key={t.label}>
            <Link href={t.href} className="block rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200 hover:ring-teal-600">
              <span className={`block text-2xl font-semibold ${t.tone}`} data-testid={`tile-${t.label.split(" ")[0].toLowerCase()}`}>
                {t.value}
              </span>
              <span className="text-sm text-slate-700">{t.label}</span>
            </Link>
          </li>
        ))}
      </ul>

      {role !== "trade" && (
        <nav className="flex gap-2" aria-label="Defect views">
          {(
            [
              ["trade", "By trade"],
              ["all", "All defects"],
            ] as const
          ).map(([value, label]) => (
            <Link
              key={value}
              href={`${base}?view=${value}`}
              aria-current={view === value ? "page" : undefined}
              className={`rounded-full px-4 py-2 text-sm font-medium ring-1 ${view === value ? "bg-teal-700 text-white ring-teal-700" : "bg-white ring-slate-300"}`}
            >
              {label}
            </Link>
          ))}
        </nav>
      )}

      {view === "trade" && role !== "trade" ? <TradeView {...props} /> : <AllView {...props} />}

      {isStaff && (
        <button
          type="button"
          onClick={openLog}
          className="fixed bottom-[calc(4.5rem+env(safe-area-inset-bottom))] right-4 z-30 rounded-full bg-teal-700 px-5 py-4 text-base font-semibold text-white shadow-lg lg:hidden"
        >
          + Log defect
        </button>
      )}

      {logging && (
        <LogDefectFlow
          projectId={projectId}
          projectName={props.projectName}
          personName={props.me.name}
          trades={props.tradeOrder}
          sheets={props.sheets}
          levels={props.levels}
          zones={props.zones}
          activeWalk={myWalk ? { id: myWalk.id, name: myWalk.name } : null}
          start={logging.start}
          fromItem={props.fromItem}
          onClose={() => {
            setLogging(null);
            if (props.fromItem) router.replace(`${base}?view=all`);
          }}
        />
      )}
    </div>
  );
}

function WalkBar({ projectId, walk, defects, today }: { projectId: string; walk: DefectWalk | null; defects: Defect[]; today: string }) {
  const [naming, setNaming] = useState<string | null>(null);
  const [result, setResult] = useState<FormState>({});
  const [pending, startTransition] = useTransition();
  const lastLevel = [...defects].sort((a, b) => b.created_at.localeCompare(a.created_at))[0]?.level ?? null;

  if (walk) {
    const count = defects.filter((d) => d.walk_id === walk.id).length;
    return (
      <div className="flex flex-wrap items-center gap-3 rounded-2xl bg-teal-50 px-4 py-3 text-sm text-teal-950 ring-1 ring-teal-200" role="status">
        <span className="flex-1">
          🚶 On a walk: <strong>{walk.name}</strong> · {count} {count === 1 ? "defect" : "defects"} logged
        </span>
        <button
          type="button"
          disabled={pending}
          onClick={() => startTransition(async () => setResult(await endWalk(projectId, walk.id)))}
          className="rounded-lg bg-white px-3 py-2 font-medium ring-1 ring-teal-300"
        >
          End walk
        </button>
      </div>
    );
  }
  if (naming !== null) {
    return (
      <form
        className="flex flex-wrap items-end gap-2 rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200"
        onSubmit={(e) => {
          e.preventDefault();
          startTransition(async () => {
            const res = await startWalk(projectId, naming);
            setResult(res);
            if (!res.error) setNaming(null);
          });
        }}
      >
        <label className="min-w-0 flex-1">
          <span className="mb-1 block text-sm font-medium text-slate-700">Walk name</span>
          <input value={naming} onChange={(e) => setNaming(e.target.value)} className="block w-full rounded-lg border border-slate-300 px-3 py-2.5 text-base" />
        </label>
        <button disabled={pending} className="rounded-lg bg-teal-700 px-4 py-2.5 text-sm font-semibold text-white">
          Start walk
        </button>
        <button type="button" onClick={() => setNaming(null)} className="px-2 py-2.5 text-sm underline">
          Cancel
        </button>
        {result.error && <p role="alert" className="w-full text-sm text-red-800">{result.error}</p>}
      </form>
    );
  }
  return (
    <div className="flex items-center gap-3 text-sm">
      <button type="button" onClick={() => setNaming(walkName(lastLevel, today))} className="rounded-lg bg-white px-3 py-2 font-medium ring-1 ring-slate-300">
        Start a defect walk
      </button>
      <span className="text-slate-600">Groups the defects you log, e.g. one floor at a time.</span>
    </div>
  );
}

// Each trade with its counts, progress, last send and the send buttons.
function TradeView({ projectId, role, defects, trades, sends }: DefectsViewProps) {
  const [result, setResult] = useState<FormState>({});
  const [pending, startTransition] = useTransition();
  const [confirming, setConfirming] = useState(false);
  const isStaff = role === "staff";
  const rows = trades
    .map((t) => {
      const mine = defects.filter((d) => d.project_trade_id === t.value);
      return { trade: t, defects: mine, counts: countDefects(mine, ""), lastSend: sends.find((s) => s.project_trade_id === t.value) };
    })
    .sort((a, b) => b.counts.open + b.counts.fixed - (a.counts.open + a.counts.fixed) || a.trade.label.localeCompare(b.trade.label));
  const toSend = rows.filter((r) => sendable(r.defects, false) > 0);

  function send(tradeIds: string[] | null, openOnly: boolean) {
    startTransition(async () => {
      setResult(await sendDefectLists(projectId, tradeIds, openOnly));
      setConfirming(false);
    });
  }

  return (
    <div className="space-y-3">
      {result.error && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">{result.error}</p>}
      {result.message && <p role="status" className="rounded-lg bg-teal-50 px-3 py-2 text-sm text-teal-900">{result.message}</p>}

      {isStaff && (
        <div className="rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200">
          {confirming ? (
            <div className="space-y-3">
              <p className="text-sm font-medium">Each trade gets an email with only their own defects that aren&apos;t closed:</p>
              <ul className="list-inside list-disc text-sm text-slate-700">
                {toSend.map((r) => (
                  <li key={r.trade.value}>
                    {r.trade.label}: {sendable(r.defects, false)}
                  </li>
                ))}
              </ul>
              <div className="flex gap-2">
                <button type="button" disabled={pending} onClick={() => send(null, false)} className="rounded-lg bg-teal-700 px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50">
                  {pending ? "Sending…" : `Send to ${toSend.length} ${toSend.length === 1 ? "trade" : "trades"}`}
                </button>
                <button type="button" onClick={() => setConfirming(false)} className="px-3 text-sm underline">
                  Cancel
                </button>
              </div>
            </div>
          ) : (
            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                disabled={toSend.length === 0}
                onClick={() => setConfirming(true)}
                className="rounded-lg bg-teal-700 px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50"
              >
                Send each trade their list
              </button>
              <span className="text-sm text-slate-600">
                {toSend.length === 0 ? "No trade has anything open." : `${toSend.length} ${toSend.length === 1 ? "trade has" : "trades have"} defects to send.`}
              </span>
            </div>
          )}
        </div>
      )}

      <ul className="space-y-3">
        {rows.map(({ trade, counts, lastSend }) => {
          const [tradeName, company] = trade.label.split(" – ");
          return (
            <li key={trade.value} className="rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200" aria-label={trade.label}>
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0">
                  <Link href={`/projects/${projectId}/defects?view=all&trade=${trade.value}`} className="font-semibold text-slate-900 underline-offset-2 hover:underline">
                    {company ?? trade.label}
                  </Link>
                  <p className="text-sm text-slate-600">{tradeName}</p>
                </div>
                <p className="flex gap-3 text-sm" data-testid="trade-counts">
                  <span className="text-red-800">{counts.open} open</span>
                  <span className="text-amber-800">{counts.fixed} fixed</span>
                  <span className="text-teal-800">{counts.closed} closed</span>
                </p>
              </div>
              {counts.total > 0 ? (
                <div className="mt-2">
                  <div
                    className="h-2 overflow-hidden rounded-full bg-slate-200"
                    role="progressbar"
                    aria-valuenow={closedPercent(counts)}
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-label={`${closedPercent(counts)}% closed`}
                  >
                    <div className="h-full rounded-full bg-teal-600" style={{ width: `${closedPercent(counts)}%` }} />
                  </div>
                  <p className="mt-1 text-xs text-slate-600">
                    {counts.closed} of {counts.total} closed
                  </p>
                </div>
              ) : (
                <p className="mt-2 text-sm text-slate-500">No defects.</p>
              )}
              {lastSend && (
                <p className="mt-2 text-xs text-slate-600">
                  {lastSend.kind === "reminder" ? "Overdue reminder sent" : `Sent${lastSend.open_only ? " (open only)" : ""}`} {formatShortDateTime(lastSend.sent_at)}
                  {lastSend.sent_by_name ? ` by ${lastSend.sent_by_name}` : ""}, {lastSend.defect_count} {lastSend.defect_count === 1 ? "defect" : "defects"}
                </p>
              )}
              {isStaff && (counts.open > 0 || counts.fixed > 0) && (
                <div className="mt-3 flex flex-wrap gap-2">
                  <button type="button" disabled={pending} onClick={() => send([trade.value], false)} className="rounded-lg px-3 py-2 text-sm font-medium ring-1 ring-teal-700 text-teal-800 disabled:opacity-50">
                    Send to this trade
                  </button>
                  {lastSend && counts.open > 0 && (
                    <button type="button" disabled={pending} onClick={() => send([trade.value], true)} className="rounded-lg px-3 py-2 text-sm font-medium ring-1 ring-slate-300 disabled:opacity-50">
                      Re-send open only
                    </button>
                  )}
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

const ORDER = { open: 0, fixed: 1, closed: 2 };

// Every defect, with filters. Tapping a row opens it in place.
function AllView(props: DefectsViewProps) {
  const { projectId, role, shown, photos, trades, walks, levels, zones, filters, filtered, today, initialDefectId } = props;
  const queue = usePhotoQueue();
  const [open, setOpen] = useState<string | null>(initialDefectId);
  const base = `/projects/${projectId}/defects`;
  const sorted = [...shown].sort((a, b) => ORDER[a.status] - ORDER[b.status] || b.number - a.number);

  useEffect(() => {
    if (initialDefectId) document.getElementById(`defect-${initialDefectId}`)?.scrollIntoView({ block: "center" });
  }, [initialDefectId]);

  const select = "rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm";
  const thumbFor = (id: string) => {
    const saved = photos.find((p) => p.defect_id === id && p.kind !== "fix") ?? photos.find((p) => p.defect_id === id);
    return saved?.thumb ?? queue.photos.find((q) => q.ownerId === id)?.previewUrl ?? null;
  };

  return (
    <div className="space-y-3">
      <form className="flex flex-wrap gap-2 rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200" aria-label="Filters">
        <input type="hidden" name="view" value="all" />
        {role !== "trade" && (
          <select name="trade" defaultValue={filters.trade ?? ""} aria-label="Trade" className={select}>
            <option value="">Any trade</option>
            {trades.map((t) => (
              <option key={t.value} value={t.value}>{t.label}</option>
            ))}
          </select>
        )}
        <select name="level" defaultValue={filters.level ?? ""} aria-label="Level" className={select}>
          <option value="">Any level</option>
          {levels.map((l) => (
            <option key={l} value={l}>{l}</option>
          ))}
        </select>
        <select name="zone" defaultValue={filters.zone ?? ""} aria-label="Zone or room" className={select}>
          <option value="">Any zone or room</option>
          {zones.map((z) => (
            <option key={z} value={z}>{z}</option>
          ))}
        </select>
        <select name="status" defaultValue={filters.status ?? ""} aria-label="Status" className={select}>
          <option value="">Any status</option>
          {DEFECT_STATUSES.map((s) => (
            <option key={s} value={s}>{DEFECT_STATUS_LABELS[s]}</option>
          ))}
          <option value="overdue">Overdue</option>
        </select>
        <select name="priority" defaultValue={filters.priority ?? ""} aria-label="Priority" className={select}>
          <option value="">Any priority</option>
          {DEFECT_PRIORITIES.map((p) => (
            <option key={p} value={p}>{DEFECT_PRIORITY_LABELS[p]}</option>
          ))}
        </select>
        {walks.length > 0 && (
          <select name="walk" defaultValue={filters.walk ?? ""} aria-label="Walk" className={select}>
            <option value="">Any walk</option>
            {walks.map((w) => (
              <option key={w.id} value={w.id}>{w.name}</option>
            ))}
          </select>
        )}
        <button className="rounded-lg bg-teal-700 px-4 py-2.5 text-sm font-semibold text-white">Apply filters</button>
        {filtered && (
          <Link href={`${base}?view=all`} className="self-center text-sm text-teal-700 underline">
            Clear
          </Link>
        )}
      </form>

      <p className="text-sm text-slate-700" role="status">
        {sorted.length} {sorted.length === 1 ? "defect" : "defects"}
        {filtered ? " match these filters" : ""}
      </p>

      {sorted.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-600">No defects.</p>
      ) : (
        <ul className="divide-y divide-slate-100 overflow-hidden rounded-2xl bg-white shadow-sm ring-1 ring-slate-200">
          {sorted.map((d) => {
            const thumb = thumbFor(d.id);
            const trade = trades.find((t) => t.value === d.project_trade_id)?.label.split(" – ")[1] ?? "";
            return (
              <li key={d.id} id={`defect-${d.id}`} className={open === d.id ? "bg-slate-50" : ""}>
                <button
                  type="button"
                  onClick={() => setOpen(open === d.id ? null : d.id)}
                  aria-expanded={open === d.id}
                  className="flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-slate-50"
                >
                  {thumb ? (
                    // eslint-disable-next-line @next/next/no-img-element -- private photos come from our own API
                    <img src={thumb} alt="" className="h-14 w-14 shrink-0 rounded-lg object-cover" />
                  ) : (
                    <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-xs text-slate-400">No photo</span>
                  )}
                  <span className="min-w-0 flex-1">
                    <span className="block font-medium">
                      <span className="text-slate-500">#{d.number}</span> {d.description}
                    </span>
                    <span className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-slate-600">
                      {locationLabel(d) && <span>{locationLabel(d)}</span>}
                      {role !== "trade" && trade && <span>{trade}</span>}
                      {dueText(d.due_date) && <span>{dueText(d.due_date)}</span>}
                      <PriorityBadge priority={d.priority} />
                      {isDefectOverdue(d, today) && <OverdueBadge />}
                    </span>
                  </span>
                  <DefectStatusPill status={d.status} />
                </button>
                {open === d.id && (
                  <DefectDetail
                    projectId={projectId}
                    projectName={props.projectName}
                    personName={props.me.name}
                    defect={d}
                    photos={photos.filter((p) => p.defect_id === d.id)}
                    role={role}
                    trades={trades}
                    walks={walks}
                    levels={levels}
                    zones={zones}
                  />
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
