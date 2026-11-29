"use client";

import Link from "next/link";
import { useEffect, useRef, useState, useTransition } from "react";
import { AddPhotoButton } from "@/components/photos/AddPhotoButton";
import { Lightbox } from "@/components/photos/Lightbox";
import { usePhotoQueue } from "@/components/photos/PhotoQueue";
import type { Defect, DefectPhoto, DefectWalk } from "@/lib/defects/data";
import {
  DEFECT_PRIORITIES,
  DEFECT_PRIORITY_LABELS,
  DEFECT_STATUS_LABELS,
  type DefectPriority,
  type DefectRole,
  type StatusAction,
  locationLabel,
  statusActions,
} from "@/lib/defects/rules";
import { formatNzDate, formatNzDateTime } from "@/lib/format";
import { getLocation, processPhoto } from "@/lib/photos/process";
import type { FormState } from "@/lib/types";
import {
  type DefectActivity,
  addDefectComment,
  loadDefectActivity,
  removeDefect,
  removeDefectPhoto,
  setDefectStatus,
  updateDefect,
} from "./actions";
import { describeDefectEvent } from "./bits";

type Option = { value: string; label: string };

const inputClass = "block w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-base";

// Opens under the defect's row: photos, details, status buttons, comments and history.
export function DefectDetail({
  projectId,
  projectName,
  personName,
  defect,
  photos,
  role,
  trades,
  walks,
  levels,
  zones,
}: {
  projectId: string;
  projectName: string;
  personName: string;
  defect: Defect;
  photos: DefectPhoto[];
  role: DefectRole;
  trades: Option[];
  walks: DefectWalk[];
  levels: string[];
  zones: string[];
}) {
  const queue = usePhotoQueue();
  const [activity, setActivity] = useState<DefectActivity[] | null>(null);
  const [result, setResult] = useState<FormState>({});
  const [pending, startTransition] = useTransition();
  const [viewing, setViewing] = useState<string | null>(null);
  const [comment, setComment] = useState("");
  const [editing, setEditing] = useState(false);
  const isStaff = role === "staff";
  const canComment = role !== "viewer";
  const queued = queue.photos.filter((p) => p.ownerId === defect.id && !photos.some((s) => s.id === p.id));

  useEffect(() => {
    let current = true;
    loadDefectActivity(defect.id).then((rows) => current && setActivity(rows));
    return () => {
      current = false;
    };
  }, [defect.id, defect.status, defect.description, defect.priority, defect.due_date, defect.level, defect.zone, defect.project_trade_id, photos.length, result]);

  function run(action: () => Promise<FormState>, after?: () => void) {
    startTransition(async () => {
      const res = await action();
      setResult(res);
      if (!res.error) after?.();
    });
  }

  const tradeName = trades.find((t) => t.value === defect.project_trade_id)?.label ?? "Trade";
  const walk = walks.find((w) => w.id === defect.walk_id);

  return (
    <div className="space-y-5 border-t border-slate-200 px-4 pb-5 pt-4">
      {result.error && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">{result.error}</p>}
      {result.message && !result.error && <p role="status" className="rounded-lg bg-teal-50 px-3 py-2 text-sm text-teal-900">{result.message}</p>}

      <section aria-label="Photos" className="space-y-2">
        <div className="flex items-center justify-between gap-3">
          <h4 className="text-sm font-semibold text-slate-700">Photos</h4>
          {isStaff && <AddPhotoButton compact onFiles={(files, source) => queue.addFiles(files, { ownerId: defect.id, source })} />}
        </div>
        {photos.length + queued.length === 0 ? (
          <p className="text-sm text-slate-500">No photos.</p>
        ) : (
          <ul className="flex gap-2 overflow-x-auto pb-1">
            {photos.map((p) => (
              <li key={p.id} className="relative shrink-0">
                <button type="button" onClick={() => setViewing(p.id)} aria-label="Open photo" className="block">
                  {/* eslint-disable-next-line @next/next/no-img-element -- private photos come from our own API */}
                  <img src={p.thumb} alt={`Photo: ${p.stamp_text.split("\n")[0]}`} className="h-24 w-24 rounded-lg object-cover ring-1 ring-slate-200" data-testid="defect-photo-thumb" />
                </button>
                {p.kind !== "logged" && (
                  <span className="pointer-events-none absolute left-1 top-1 rounded bg-teal-800/90 px-1.5 py-0.5 text-[10px] font-semibold text-white">
                    {p.kind === "fix" ? "Fix" : "QA"}
                  </span>
                )}
                {p.marked && <span className="pointer-events-none absolute right-1 top-1 rounded bg-red-600 px-1 text-[10px] font-semibold text-white">Marked</span>}
              </li>
            ))}
            {queued.map((q) => (
              <li key={q.id} className="relative h-24 w-24 shrink-0 overflow-hidden rounded-lg bg-slate-200">
                {q.previewUrl && (
                  // eslint-disable-next-line @next/next/no-img-element -- a local preview of a photo being uploaded
                  <img src={q.previewUrl} alt="Photo uploading" className="h-full w-full object-cover opacity-70" />
                )}
                {q.state === "failed" ? (
                  <button type="button" onClick={() => queue.retry(q.id)} className="absolute inset-0 flex items-center justify-center bg-red-900/70 p-1 text-xs font-semibold text-white">
                    Tap to retry
                  </button>
                ) : (
                  <span role="status" className="absolute inset-x-0 bottom-0 bg-black/60 py-0.5 text-center text-[10px] text-white">
                    {q.state === "done" ? "Saved" : q.state === "waiting-to-retry" ? "Retrying…" : `Uploading ${q.progress}%`}
                  </span>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>

      {editing ? (
        <EditDefect
          defect={defect}
          trades={trades}
          walks={walks}
          levels={levels}
          zones={zones}
          pending={pending}
          onCancel={() => setEditing(false)}
          onSave={(fields) => run(() => updateDefect(projectId, defect.id, fields), () => setEditing(false))}
        />
      ) : (
        <dl className="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-2">
          <Detail label="Trade" value={tradeName} />
          <Detail label="Location" value={locationLabel(defect) || "Not given"} />
          <Detail label="Priority" value={DEFECT_PRIORITY_LABELS[defect.priority]} />
          <Detail label="Due" value={defect.due_date ? formatNzDate(defect.due_date) : "No due date"} />
          {walk && <Detail label="Walk" value={walk.name} />}
          <Detail label="Logged" value={formatNzDateTime(defect.created_at)} />
          {defect.qa_item_id && defect.qa_sheet_id && role !== "trade" && (
            <div className="sm:col-span-2">
              <Link href={`/projects/${projectId}/sheets/${defect.qa_sheet_id}?item=${defect.qa_item_id}`} className="text-teal-700 underline">
                Open the QA item it came from
              </Link>
            </div>
          )}
        </dl>
      )}

      <StatusControls
        projectId={projectId}
        projectName={projectName}
        personName={personName}
        defect={defect}
        actions={statusActions(role, defect.status)}
        pending={pending}
        onRun={run}
      />
      {role === "viewer" && <p className="text-sm text-slate-500">Read only.</p>}

      {isStaff && !editing && (
        <div className="flex flex-wrap gap-3 text-sm">
          <button type="button" onClick={() => setEditing(true)} className="rounded-lg px-3 py-2 font-medium ring-1 ring-slate-300">
            Edit details
          </button>
          <button
            type="button"
            disabled={pending}
            onClick={() => {
              const reason = window.prompt("Why are you removing this defect? It stays in the record.");
              if (reason?.trim()) run(() => removeDefect(projectId, defect.id, reason));
            }}
            className="rounded-lg px-3 py-2 text-red-700 ring-1 ring-red-200"
          >
            Remove defect
          </button>
        </div>
      )}

      <div>
        <h4 className="mb-2 text-sm font-semibold text-slate-700">Comments and history</h4>
        {activity === null ? (
          <p className="text-sm text-slate-500">Loading…</p>
        ) : (
          <ol className="space-y-2">
            {activity.map((entry) =>
              entry.type === "comment" ? (
                <li key={entry.id} className="rounded-lg bg-white p-3 text-sm shadow-sm ring-1 ring-slate-200">
                  <p className="whitespace-pre-wrap text-slate-900">{entry.body}</p>
                  <p className="mt-1 text-xs text-slate-500">
                    {entry.who} · {formatNzDateTime(entry.at)}
                  </p>
                </li>
              ) : (
                <li key={entry.id} className={`text-sm ${entry.kind === "status" && entry.newValue === "open" ? "font-medium text-red-800" : "text-slate-600"}`}>
                  {entry.kind === "sent" && entry.who === "System" ? "Overdue reminder: " : `${entry.who} `}
                  {describeDefectEvent(entry)} · <span className="text-xs">{formatNzDateTime(entry.at)}</span>
                </li>
              ),
            )}
          </ol>
        )}
        {canComment && (
          <form
            className="mt-3 space-y-2"
            onSubmit={(e) => {
              e.preventDefault();
              run(() => addDefectComment(projectId, defect.id, comment), () => setComment(""));
            }}
          >
            <label className="sr-only" htmlFor={`defect-comment-${defect.id}`}>
              Add a comment
            </label>
            <textarea
              id={`defect-comment-${defect.id}`}
              value={comment}
              onChange={(e) => setComment(e.target.value)}
              rows={2}
              placeholder="Add a comment"
              className="block w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-base"
            />
            <button type="submit" disabled={pending || !comment.trim()} className="rounded-lg bg-teal-700 px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50">
              Post comment
            </button>
          </form>
        )}
      </div>

      {viewing && (
        <Lightbox
          photos={photos.map((p) => ({ ...p, caption: p.kind === "fix" ? "Photo of the fix" : p.kind === "qa" ? "From the QA item" : undefined }))}
          startId={viewing}
          trades={[]}
          canChangeTrade={() => false}
          canRemove={isStaff && photos.find((p) => p.id === viewing)?.kind !== "qa"}
          onRemove={(photoId, reason) => removeDefectPhoto(projectId, photoId, reason)}
          onClose={() => setViewing(null)}
        />
      )}
    </div>
  );
}

function Detail({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-slate-500">{label}</dt>
      <dd className="font-medium text-slate-900">{value}</dd>
    </div>
  );
}

// Mark fixed, Close and Reopen, depending on who's looking. The trade's own
// subcontractor has to add a photo of the fix: it uploads first, then marks it fixed.
function StatusControls({
  projectId,
  projectName,
  personName,
  defect,
  actions,
  pending,
  onRun,
}: {
  projectId: string;
  projectName: string;
  personName: string;
  defect: Defect;
  actions: StatusAction[];
  pending: boolean;
  onRun: (action: () => Promise<FormState>, after?: () => void) => void;
}) {
  const queue = usePhotoQueue();
  const [asking, setAsking] = useState<StatusAction | null>(null);
  const [note, setNote] = useState("");
  const [fixPhoto, setFixPhoto] = useState<{ id: string; preview: string } | null>(null);
  const [stamping, setStamping] = useState(false);
  const [waiting, setWaiting] = useState<string | null>(null); // fix photo id we're waiting on
  const [error, setError] = useState<string | null>(null);
  const sentFor = useRef<string | null>(null);
  const pendingFix = useRef<{ id: string; processed: Awaited<ReturnType<typeof processPhoto>> } | null>(null);

  // Once the fix photo has uploaded, mark the defect fixed with it.
  const uploaded = waiting ? queue.photos.find((p) => p.id === waiting) : undefined;
  useEffect(() => {
    if (!waiting || uploaded?.state !== "done" || sentFor.current === waiting) return;
    sentFor.current = waiting;
    const photoId = waiting;
    onRun(
      () => setDefectStatus(projectId, defect.id, "fixed", note, photoId),
      () => {
        setWaiting(null);
        setAsking(null);
        setFixPhoto(null);
        setNote("");
      },
    );
  }, [waiting, uploaded?.state, onRun, projectId, defect.id, note]);

  async function takeFixPhoto(files: File[], source: "camera" | "gallery") {
    setError(null);
    setStamping(true);
    try {
      const processed = await processPhoto(files[0], {
        source,
        deviceLocation: source === "camera" ? await getLocation() : null,
        projectName,
        personName,
      });
      const id = crypto.randomUUID();
      setFixPhoto({ id, preview: URL.createObjectURL(processed.thumb) });
      // Held until "Mark fixed" is pressed.
      pendingFix.current = { id, processed };
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't read that photo.");
    } finally {
      setStamping(false);
    }
  }
  function confirm(action: StatusAction) {
    if (action.needsPhoto) {
      const shot = pendingFix.current;
      if (!shot) return setError("Add a photo of the fix first.");
      queue.addProcessed([{ id: shot.id, processed: shot.processed, marked: null, markedThumb: null, markup: null }], {
        ownerId: defect.id,
        purpose: "fix",
      });
      pendingFix.current = null;
      setWaiting(shot.id);
      return;
    }
    onRun(
      () => setDefectStatus(projectId, defect.id, action.to, note || null),
      () => {
        setAsking(null);
        setNote("");
      },
    );
  }

  return (
    <div className="space-y-3">
      <p className="text-sm">
        <span className="text-slate-600">Status: </span>
        <span className="font-semibold">{DEFECT_STATUS_LABELS[defect.status]}</span>
        {defect.status_changed_at && <span className="text-slate-500"> since {formatNzDateTime(defect.status_changed_at)}</span>}
      </p>

      {!asking && actions.length > 0 && (
        <div className="flex flex-wrap gap-2" role="group" aria-label="Change status">
          {actions.map((action) => (
            <button
              key={action.to}
              type="button"
              disabled={pending}
              onClick={() => (action.needsNote || action.needsPhoto ? setAsking(action) : confirm(action))}
              className={`rounded-lg px-4 py-2.5 text-sm font-semibold disabled:opacity-50 ${
                action.to === "closed"
                  ? "bg-teal-700 text-white"
                  : action.to === "open"
                    ? "text-red-800 ring-1 ring-red-300"
                    : "bg-amber-500 text-white"
              }`}
            >
              {action.label}
            </button>
          ))}
        </div>
      )}

      {asking && (
        <div className="space-y-3 rounded-lg bg-white p-3 ring-1 ring-slate-200">
          {asking.needsPhoto && (
            <div className="space-y-2">
              <p className="text-sm font-medium">Add a photo of the fix</p>
              {fixPhoto ? (
                // eslint-disable-next-line @next/next/no-img-element -- a local preview before upload
                <img src={fixPhoto.preview} alt="Photo of the fix" className="h-24 w-24 rounded-lg object-cover" />
              ) : (
                <AddPhotoButton label="📷 Photo of the fix" onFiles={takeFixPhoto} />
              )}
              {stamping && <p className="text-sm text-slate-600">Stamping…</p>}
            </div>
          )}
          <label className="block">
            <span className="mb-1 block text-sm font-medium text-slate-700">
              {asking.needsNote ? "Why is it being reopened?" : "Note (optional)"}
            </span>
            <textarea value={note} onChange={(e) => setNote(e.target.value)} rows={2} className="block w-full rounded-lg border border-slate-300 px-3 py-2 text-base" />
          </label>
          {error && <p role="alert" className="text-sm text-red-800">{error}</p>}
          {waiting && (
            <p role="status" className="text-sm text-slate-700">
              {uploaded?.state === "failed" ? (
                <button type="button" onClick={() => queue.retry(waiting)} className="underline">
                  Upload failed. Tap to retry.
                </button>
              ) : (
                `Uploading the photo${uploaded ? ` ${uploaded.progress}%` : ""}, then marking it fixed…`
              )}
            </p>
          )}
          <div className="flex gap-2">
            <button
              type="button"
              disabled={pending || Boolean(waiting) || stamping || (asking.needsNote && !note.trim()) || (asking.needsPhoto && !fixPhoto)}
              onClick={() => confirm(asking)}
              className="rounded-lg bg-teal-700 px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50"
            >
              {asking.label}
            </button>
            {!waiting && (
              <button type="button" onClick={() => setAsking(null)} className="px-3 text-sm underline">
                Cancel
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

function EditDefect({
  defect,
  trades,
  walks,
  levels,
  zones,
  pending,
  onSave,
  onCancel,
}: {
  defect: Defect;
  trades: Option[];
  walks: DefectWalk[];
  levels: string[];
  zones: string[];
  pending: boolean;
  onSave: (fields: Parameters<typeof updateDefect>[2]) => void;
  onCancel: () => void;
}) {
  const [f, setF] = useState({
    description: defect.description,
    tradeId: defect.project_trade_id,
    level: defect.level ?? "",
    zone: defect.zone ?? "",
    priority: defect.priority,
    dueDate: defect.due_date ?? "",
    walkId: defect.walk_id ?? "",
  });
  return (
    <form
      className="grid gap-3 sm:grid-cols-2"
      onSubmit={(e) => {
        e.preventDefault();
        onSave({ ...f, dueDate: f.dueDate || null, walkId: f.walkId || null, qaItemId: defect.qa_item_id });
      }}
    >
      <label className="block sm:col-span-2">
        <span className="mb-1 block text-sm font-medium text-slate-700">Description</span>
        <input value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} className={inputClass} />
      </label>
      <label className="block sm:col-span-2">
        <span className="mb-1 block text-sm font-medium text-slate-700">Trade</span>
        <select value={f.tradeId} onChange={(e) => setF({ ...f, tradeId: e.target.value })} className={inputClass}>
          {trades.map((t) => (
            <option key={t.value} value={t.value}>{t.label}</option>
          ))}
        </select>
      </label>
      <label className="block">
        <span className="mb-1 block text-sm font-medium text-slate-700">Level</span>
        <input value={f.level} onChange={(e) => setF({ ...f, level: e.target.value })} list={`levels-${defect.id}`} className={inputClass} />
        <datalist id={`levels-${defect.id}`}>{levels.map((l) => <option key={l} value={l} />)}</datalist>
      </label>
      <label className="block">
        <span className="mb-1 block text-sm font-medium text-slate-700">Zone or room</span>
        <input value={f.zone} onChange={(e) => setF({ ...f, zone: e.target.value })} list={`zones-${defect.id}`} className={inputClass} />
        <datalist id={`zones-${defect.id}`}>{zones.map((z) => <option key={z} value={z} />)}</datalist>
      </label>
      <label className="block">
        <span className="mb-1 block text-sm font-medium text-slate-700">Priority</span>
        <select value={f.priority} onChange={(e) => setF({ ...f, priority: e.target.value as DefectPriority })} className={inputClass}>
          {DEFECT_PRIORITIES.map((p) => (
            <option key={p} value={p}>{DEFECT_PRIORITY_LABELS[p]}</option>
          ))}
        </select>
      </label>
      <label className="block">
        <span className="mb-1 block text-sm font-medium text-slate-700">Due date</span>
        <input type="date" value={f.dueDate} onChange={(e) => setF({ ...f, dueDate: e.target.value })} className={inputClass} />
      </label>
      <label className="block sm:col-span-2">
        <span className="mb-1 block text-sm font-medium text-slate-700">Walk</span>
        <select value={f.walkId} onChange={(e) => setF({ ...f, walkId: e.target.value })} className={inputClass}>
          <option value="">Not part of a walk</option>
          {walks.map((w) => (
            <option key={w.id} value={w.id}>{w.name}</option>
          ))}
        </select>
      </label>
      <div className="flex gap-2 sm:col-span-2">
        <button disabled={pending} className="rounded-lg bg-teal-700 px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50">
          Save changes
        </button>
        <button type="button" onClick={onCancel} className="px-3 text-sm underline">
          Cancel
        </button>
      </div>
    </form>
  );
}
