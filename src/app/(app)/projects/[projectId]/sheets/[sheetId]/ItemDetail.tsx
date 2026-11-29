"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { AddPhotoButton } from "@/components/photos/AddPhotoButton";
import { usePhotoQueue } from "@/components/photos/PhotoQueue";
import { photoUrl } from "@/lib/photos/paths";
import { formatNzDate, formatNzDateTime } from "@/lib/format";
import { formatReminderTime, formatShortDateTime, isOverdue, nzDate, nzToUtc, quickPicks } from "@/lib/time/nz";
import { QA_STATUS_LABELS, type QaRole, canAssign, canChangeStatus, canComment, canEditItems } from "@/lib/qa/status";
import type { FormState, ItemReminder, QaItem, QaStatus, ReminderSendTo, SheetPhoto } from "@/lib/types";
import { type Activity, addComment, assignItem, cancelReminder, loadItemActivity, setReminder } from "../actions";
import { setItemTrade } from "../photo-actions";
import { ItemEditControls } from "./EditControls";
import { ItemPhotos } from "./ItemPhotos";

type AssigneeOption = { value: string; label: string; group: "People" | "Trades" };

// Opens under the item row: comments, assigning, reminder and history.
export function ItemDetail({
  projectId,
  sheetId,
  item,
  role,
  assignees,
  failPrompt,
  editing,
  isFirst,
  isLast,
  onStatus,
  onDismissPrompt,
  photos,
  reminder,
  trades,
  tradeUsage,
  myId,
}: {
  projectId: string;
  sheetId: string;
  item: QaItem;
  role: QaRole;
  assignees: AssigneeOption[];
  failPrompt: boolean;
  editing: boolean;
  isFirst: boolean;
  isLast: boolean;
  onStatus: (status: QaStatus) => void;
  onDismissPrompt: () => void;
  photos: SheetPhoto[];
  reminder: ItemReminder | null;
  trades: { value: string; label: string }[];
  tradeUsage: Record<string, number>;
  myId: string;
}) {
  const router = useRouter();
  const queue = usePhotoQueue();
  const [activity, setActivity] = useState<Activity[] | null>(null);
  const [comment, setComment] = useState("");
  const [commentFiles, setCommentFiles] = useState<{ files: File[]; source: "camera" | "gallery" } | null>(null);
  const [result, setResult] = useState<FormState>({});
  const [pending, startTransition] = useTransition();
  const commentBox = useRef<HTMLTextAreaElement>(null);
  const currentAssignee = item.assigned_user_id
    ? `user:${item.assigned_user_id}`
    : item.assigned_trade_id
      ? `trade:${item.assigned_trade_id}`
      : "";

  // Load comments and history, and reload when the item changes.
  useEffect(() => {
    let current = true;
    loadItemActivity(item.id).then((rows) => {
      if (current) setActivity(rows);
    });
    return () => {
      current = false;
    };
  }, [item.id, item.status, item.assigned_user_id, item.assigned_trade_id, item.trade_id, item.reminder_due_at, reminder?.id, item.comment_count, photos.length]);

  useEffect(() => {
    if (failPrompt) commentBox.current?.focus();
  }, [failPrompt]);

  function run(action: () => Promise<FormState>, after?: () => void) {
    startTransition(async () => {
      const res = await action();
      setResult(res);
      if (!res.error) after?.();
    });
  }

  return (
    <div className="space-y-5 border-t border-slate-200 px-4 pb-5 pt-4">
      {failPrompt && (
        <div role="status" className="flex items-start justify-between gap-3 rounded-lg bg-red-50 p-3 text-sm text-red-900">
          <span>
            <strong>Marked as Fail.</strong> Add a comment and assign someone to fix it.
          </span>
          <button type="button" onClick={onDismissPrompt} className="shrink-0 underline">
            Later
          </button>
        </div>
      )}

      {result.error && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">{result.error}</p>}

      <div className="flex flex-wrap items-center gap-2">
        <span className="text-sm text-slate-600">Status:</span>
        {(["not_started", "in_progress"] as const).map((status) => (
          <button
            key={status}
            type="button"
            aria-pressed={item.status === status}
            disabled={!canChangeStatus(role, item.status, status)}
            onClick={() => onStatus(status)}
            className={`rounded-full border px-3 py-1.5 text-sm disabled:opacity-40 ${
              item.status === status ? "border-sky-700 bg-sky-700 text-white" : "border-slate-300 bg-white"
            }`}
          >
            {QA_STATUS_LABELS[status]}
          </button>
        ))}
        {!["not_started", "in_progress"].includes(item.status) && (
          <span className="text-sm font-medium">Currently {QA_STATUS_LABELS[item.status]}</span>
        )}
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <label className="block">
          <span className="mb-1 block text-sm font-medium text-slate-700">Assigned to</span>
          <select
            value={currentAssignee}
            disabled={!canAssign(role) || pending}
            onChange={(e) => run(() => assignItem(projectId, item.id, e.target.value), onDismissPrompt)}
            className={`block w-full rounded-lg border bg-white px-3 py-3 text-base disabled:bg-slate-50 ${
              failPrompt && !currentAssignee ? "border-red-400 ring-2 ring-red-200" : "border-slate-300"
            }`}
          >
            <option value="">No one</option>
            {(["People", "Trades"] as const).map((group) => (
              <optgroup key={group} label={group}>
                {assignees
                  .filter((a) => a.group === group)
                  .map((a) => (
                    <option key={a.value} value={a.value}>
                      {a.label}
                    </option>
                  ))}
              </optgroup>
            ))}
          </select>
        </label>

        <label className="block">
          <span className="mb-1 block text-sm font-medium text-slate-700">Trade</span>
          <select
            value={item.trade_id ?? ""}
            disabled={!canAssign(role) || pending}
            onChange={(e) => run(() => setItemTrade(projectId, item.id, e.target.value || null), () => router.refresh())}
            className="block w-full rounded-lg border border-slate-300 bg-white px-3 py-3 text-base disabled:bg-slate-50"
          >
            <option value="">No trade</option>
            {trades.map((t) => (
              <option key={t.value} value={t.value}>{t.label}</option>
            ))}
          </select>
        </label>

        <ReminderField
          key={reminder?.id ?? "none"}
          item={item}
          reminder={reminder}
          myId={myId}
          canEdit={canAssign(role)}
          pending={pending}
          onSave={(dueAt, sendTo) =>
            run(() => setReminder(projectId, item.id, dueAt, sendTo, "email"), () => router.refresh())
          }
          onCancel={() => run(() => cancelReminder(projectId, item.id), () => router.refresh())}
        />
      </div>

      <ItemPhotos
        projectId={projectId}
        item={item}
        photos={photos.filter((p) => !p.comment_id)}
        trades={trades}
        tradeUsage={tradeUsage}
        myId={myId}
        canAdd={canComment(role)}
        canSetItemTrade={canAssign(role)}
        canRemove={canEditItems(role)}
        isStaff={canAssign(role)}
      />

      {item.status === "fail" && canAssign(role) && (
        <Link
          href={`/projects/${projectId}/defects?fromItem=${item.id}`}
          className="inline-block rounded-lg px-4 py-2.5 text-sm font-semibold text-red-800 ring-1 ring-red-300"
        >
          Create defect from this item
        </Link>
      )}

      <div>
        <h4 className="mb-2 text-sm font-semibold text-slate-700">Comments and history</h4>
        {activity === null ? (
          <p className="text-sm text-slate-500">Loading…</p>
        ) : activity.length === 0 ? (
          <p className="text-sm text-slate-500">Nothing yet.</p>
        ) : (
          <ol className="space-y-2">
            {activity.map((entry) => (
              <ActivityLine key={entry.id} entry={entry} photos={photos} />
            ))}
          </ol>
        )}

        {canComment(role) && (
          <form
            className="mt-3 space-y-2"
            onSubmit={(e) => {
              e.preventDefault();
              const attached = commentFiles;
              startTransition(async () => {
                const res = await addComment(projectId, item.id, comment);
                setResult(res);
                if (res.error) return;
                setComment("");
                setCommentFiles(null);
                // Photos on a comment upload in the background, linked to it.
                if (attached && res.commentId) {
                  queue.addFiles(attached.files, { ownerId: item.id, commentId: res.commentId, source: attached.source });
                }
              });
            }}
          >
            <label className="sr-only" htmlFor={`comment-${item.id}`}>
              Add a comment
            </label>
            <textarea
              id={`comment-${item.id}`}
              ref={commentBox}
              value={comment}
              onChange={(e) => setComment(e.target.value)}
              rows={2}
              placeholder={failPrompt ? "What's wrong, and what needs fixing?" : "Add a comment"}
              className={`block w-full rounded-lg border bg-white px-3 py-2.5 text-base ${
                failPrompt ? "border-red-400 ring-2 ring-red-200" : "border-slate-300"
              }`}
            />
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="submit"
                disabled={pending || !comment.trim()}
                className="rounded-lg bg-teal-700 px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50"
              >
                {pending ? "Saving…" : "Post comment"}
              </button>
              <AddPhotoButton compact label="📷 Attach" onFiles={(files, source) => setCommentFiles({ files, source })} />
              {commentFiles && (
                <span className="text-sm text-slate-600">
                  {commentFiles.files.length} photo{commentFiles.files.length === 1 ? "" : "s"} attached{" "}
                  <button type="button" onClick={() => setCommentFiles(null)} className="underline">
                    remove
                  </button>
                </span>
              )}
            </div>
          </form>
        )}
      </div>

      {editing && <ItemEditControls projectId={projectId} sheetId={sheetId} item={item} isFirst={isFirst} isLast={isLast} />}
    </div>
  );
}

const SEND_TO_OPTIONS: { value: ReminderSendTo; label: string }[] = [
  { value: "me", label: "Me" },
  { value: "assignee", label: "Assignee" },
  { value: "both", label: "Both" },
];

// "to you and the assignee"
function sendToText(sendTo: ReminderSendTo, mine: boolean) {
  const me = mine ? "you" : "the person who set it";
  if (sendTo === "me") return `to ${me}`;
  if (sendTo === "assignee") return "to the assignee";
  return `to ${me} and the assignee`;
}

// Reminder on an item: quick picks or a custom NZ date and time, who gets it,
// and the channel. Sent by the scheduled job (see src/lib/jobs/run.ts).
function ReminderField({
  item,
  reminder,
  myId,
  canEdit,
  pending,
  onSave,
  onCancel,
}: {
  item: QaItem;
  reminder: ItemReminder | null;
  myId: string;
  canEdit: boolean;
  pending: boolean;
  onSave: (dueAt: string, sendTo: ReminderSendTo) => void;
  onCancel: () => void;
}) {
  const [now] = useState(() => new Date());
  const picks = quickPicks(now);
  const hasAssignee = Boolean(item.assigned_user_id || item.assigned_trade_id);
  const [editing, setEditing] = useState(false);
  const [choice, setChoice] = useState<number | "custom" | null>(null);
  const [customDate, setCustomDate] = useState(() => nzDate(picks[0].at));
  const [customTime, setCustomTime] = useState("07:00");
  const [sendTo, setSendTo] = useState<ReminderSendTo>(hasAssignee ? "both" : "me");

  const custom = choice === "custom" && customDate && customTime ? nzToUtc(customDate, customTime) : null;
  const dueAt = typeof choice === "number" ? picks[choice].at : custom?.at ?? null;
  const inPast = dueAt !== null && dueAt <= new Date();
  const overdue = isOverdue(item, now);
  const needsAssignee = sendTo !== "me" && !hasAssignee;

  if (reminder && !editing) {
    return (
      <div className="sm:col-span-2">
        <span className="mb-1 block text-sm font-medium text-slate-700">Reminder</span>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-lg bg-amber-50 px-3 py-2.5 text-sm text-amber-950 ring-1 ring-amber-200">
          <span className="min-w-0 flex-1">
            ⏰ {formatReminderTime(reminder.due_at, now)} · {sendToText(reminder.send_to, reminder.created_by === myId)} · by email
          </span>
          {canEdit && (
            <span className="flex gap-3">
              <button type="button" disabled={pending} onClick={() => setEditing(true)} className="font-medium underline">
                Change
              </button>
              <button type="button" disabled={pending} onClick={onCancel} className="font-medium underline">
                Cancel reminder
              </button>
            </span>
          )}
        </div>
      </div>
    );
  }

  if (!canEdit) {
    return (
      <div className="sm:col-span-2">
        <span className="mb-1 block text-sm font-medium text-slate-700">Reminder</span>
        <p className="text-sm text-slate-600">
          {overdue && item.reminder_due_at ? `Overdue since ${formatReminderTime(item.reminder_due_at, now)}.` : "No reminder set."}
        </p>
      </div>
    );
  }

  return (
    <fieldset className="space-y-3 sm:col-span-2">
      <legend className="mb-1 block text-sm font-medium text-slate-700">Reminder</legend>
      {overdue && item.reminder_due_at && !reminder && (
        <p className="text-sm font-medium text-red-800">Overdue since {formatReminderTime(item.reminder_due_at, now)}.</p>
      )}
      <div className="flex flex-wrap gap-2" role="group" aria-label="When">
        {picks.map((pick, index) => (
          <button
            key={pick.label}
            type="button"
            aria-pressed={choice === index}
            onClick={() => setChoice(index)}
            className={`rounded-full border px-3 py-1.5 text-sm ${
              choice === index ? "border-sky-700 bg-sky-700 text-white" : "border-slate-300 bg-white"
            }`}
          >
            {pick.label}
          </button>
        ))}
        <button
          type="button"
          aria-pressed={choice === "custom"}
          onClick={() => setChoice("custom")}
          className={`rounded-full border px-3 py-1.5 text-sm ${
            choice === "custom" ? "border-sky-700 bg-sky-700 text-white" : "border-slate-300 bg-white"
          }`}
        >
          Custom
        </button>
      </div>

      {choice === "custom" && (
        <div className="flex gap-2">
          <input
            type="date"
            value={customDate}
            onChange={(e) => setCustomDate(e.target.value)}
            aria-label="Reminder date"
            className="min-w-0 flex-1 rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-base"
          />
          <input
            type="time"
            value={customTime}
            onChange={(e) => setCustomTime(e.target.value)}
            aria-label="Reminder time"
            className="w-32 rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-base"
          />
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2 text-sm" role="radiogroup" aria-label="Send to">
        <span className="text-slate-600">Send to:</span>
        {SEND_TO_OPTIONS.map((option) => {
          const unavailable = option.value !== "me" && !hasAssignee;
          return (
            <label
              key={option.value}
              className={`flex items-center gap-1.5 rounded-full border px-3 py-1.5 ${
                sendTo === option.value ? "border-teal-700 bg-teal-50" : "border-slate-300 bg-white"
              } ${unavailable ? "opacity-40" : ""}`}
            >
              <input
                type="radio"
                name={`send-to-${item.id}`}
                value={option.value}
                checked={sendTo === option.value}
                disabled={unavailable}
                onChange={() => setSendTo(option.value)}
              />
              {option.label}
            </label>
          );
        })}
      </div>

      <div className="flex flex-wrap items-center gap-2 text-sm" role="radiogroup" aria-label="Channel">
        <span className="text-slate-600">By:</span>
        <label className="flex items-center gap-1.5 rounded-full border border-teal-700 bg-teal-50 px-3 py-1.5">
          <input type="radio" name={`channel-${item.id}`} value="email" checked readOnly />
          Email
        </label>
        <label className="flex items-center gap-1.5 rounded-full border border-slate-300 bg-white px-3 py-1.5 text-slate-400">
          <input type="radio" name={`channel-${item.id}`} value="text" disabled />
          Text message <span className="text-xs">(coming soon)</span>
        </label>
      </div>

      {dueAt && (
        <p className={`text-sm ${inPast ? "text-red-800" : "text-slate-600"}`}>
          {inPast
            ? "That time has passed. Choose a time in the future."
            : `Sends ${formatReminderTime(dueAt, now)} ${sendToText(sendTo, true)}.`}
          {custom?.adjusted && " That time doesn't exist on the day daylight saving starts, so it's an hour later."}
        </p>
      )}
      {needsAssignee && <p className="text-sm text-slate-600">Assign someone first to send it to the assignee.</p>}

      <div className="flex gap-2">
        <button
          type="button"
          disabled={pending || !dueAt || inPast || needsAssignee}
          onClick={() => dueAt && onSave(dueAt.toISOString(), sendTo)}
          className="rounded-lg bg-teal-700 px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50"
        >
          Set reminder
        </button>
        {reminder && (
          <button type="button" onClick={() => setEditing(false)} className="rounded-lg px-3 py-2.5 text-sm underline">
            Keep current reminder
          </button>
        )}
      </div>
    </fieldset>
  );
}

// Reminder history values: "2026-12-04T18:00:00Z|both|email" (stage 5) or "2026-12-04 email" (stage 3).
function reminderText(value: string): string {
  if (value.includes("|")) {
    const [at, sendTo, channel] = value.split("|");
    const who = sendTo === "me" ? "the person who set it" : sendTo === "assignee" ? "the assignee" : "both";
    return `${formatReminderTime(at)} (to ${who}, by ${channel === "text" ? "text" : "email"})`;
  }
  const [date, channel] = value.split(" ");
  return `${formatNzDate(date)} by ${channel === "text" ? "text" : "email"}`;
}

function describe(entry: Activity): string {
  const status = (value: string | null) => QA_STATUS_LABELS[(value ?? "not_started") as QaStatus] ?? value;
  switch (entry.kind) {
    case "status":
      return `changed the status from ${status(entry.oldValue)} to ${status(entry.newValue)}`;
    case "assigned":
      return entry.newValue ? `assigned it to ${entry.newValue}` : `removed the assignee (${entry.oldValue ?? "no one"})`;
    case "reminder":
      if (entry.newValue && entry.oldValue) return `changed the reminder to ${reminderText(entry.newValue)}`;
      if (entry.newValue) return `set a reminder for ${reminderText(entry.newValue)}`;
      return entry.oldValue ? `cancelled the reminder for ${reminderText(entry.oldValue)}` : "cleared the reminder";
    case "reminder_sent":
      return `Reminder sent to ${entry.newValue} by ${entry.oldValue === "text" ? "text" : "email"}, ${formatShortDateTime(entry.at)}`;
    case "reminder_skipped": {
      const reason = entry.newValue ?? "";
      return `Reminder not sent: ${reason.charAt(0).toLowerCase()}${reason.slice(1)}`;
    }
    case "created":
      return "added this item";
    case "edited":
      return `edited the ${entry.newValue}`;
    case "removed":
      return "removed this item";
    case "trade":
      return entry.newValue ? `set the item's trade to ${entry.newValue}` : "cleared the item's trade";
    case "photo_added":
      return entry.newValue ? `added a photo (${entry.newValue})` : "added a photo";
    case "photo_trade":
      return entry.newValue ? `tagged a photo to ${entry.newValue}` : "cleared a photo's trade";
    case "photo_removed":
      return `removed a photo: "${entry.newValue}"`;
    case "defect_created":
      return `created defect ${entry.newValue} from this item`;
    default:
      return entry.kind;
  }
}

function ActivityLine({ entry, photos }: { entry: Activity; photos: SheetPhoto[] }) {
  if (entry.type === "comment") {
    const attached = photos.filter((p) => p.comment_id === entry.id);
    return (
      <li className="rounded-lg bg-white p-3 text-sm shadow-sm ring-1 ring-slate-200">
        <p className="whitespace-pre-wrap text-slate-900">{entry.body}</p>
        {attached.length > 0 && (
          <span className="mt-2 flex gap-2">
            {attached.map((p) => (
              // eslint-disable-next-line @next/next/no-img-element -- private photos come from our own API
              <img key={p.id} src={photoUrl(p.id, "thumb")} alt="Photo with comment" className="h-16 w-16 rounded object-cover" />
            ))}
          </span>
        )}
        <p className="mt-1 text-xs text-slate-500">
          {entry.who} · {formatNzDateTime(entry.at)}
        </p>
      </li>
    );
  }
  const isFail = entry.kind === "status" && entry.newValue === "fail";
  const photo = entry.kind === "photo_added" && entry.photoId ? photos.find((p) => p.id === entry.photoId) : undefined;
  return (
    <li className={`flex items-center gap-2 text-sm ${isFail ? "font-medium text-red-800" : "text-slate-600"}`}>
      {photo && (
        // eslint-disable-next-line @next/next/no-img-element -- private photos come from our own API
        <img src={photoUrl(photo.id, "thumb")} alt="" className="h-8 w-8 shrink-0 rounded object-cover" />
      )}
      {entry.kind === "reminder_sent" || entry.kind === "reminder_skipped" ? (
        <span>⏰ {describe(entry)}</span>
      ) : (
        <span>
          {entry.who} {describe(entry)} · <span className="text-xs">{formatNzDateTime(entry.at)}</span>
        </span>
      )}
    </li>
  );
}
