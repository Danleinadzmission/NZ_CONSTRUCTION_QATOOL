"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { formatNzDate, formatNzDateTime } from "@/lib/format";
import { QA_STATUS_LABELS, type QaRole, canAssign, canChangeStatus, canComment } from "@/lib/qa/status";
import type { FormState, QaItem, QaStatus, ReminderChannel } from "@/lib/types";
import { type Activity, addComment, assignItem, loadItemActivity, setReminder } from "../actions";
import { ItemEditControls } from "./EditControls";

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
}) {
  const [activity, setActivity] = useState<Activity[] | null>(null);
  const [comment, setComment] = useState("");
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
  }, [item.id, item.status, item.assigned_user_id, item.assigned_trade_id, item.reminder_date, item.comment_count]);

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

        <ReminderField
          key={`${item.reminder_date}-${item.reminder_channel}`}
          date={item.reminder_date}
          channel={item.reminder_channel}
          disabled={!canAssign(role) || pending}
          onSave={(date, channel) => run(() => setReminder(projectId, item.id, date, channel))}
        />
      </div>

      <div>
        <h4 className="mb-2 text-sm font-semibold text-slate-700">Comments and history</h4>
        {activity === null ? (
          <p className="text-sm text-slate-500">Loading…</p>
        ) : activity.length === 0 ? (
          <p className="text-sm text-slate-500">Nothing yet.</p>
        ) : (
          <ol className="space-y-2">
            {activity.map((entry) => (
              <ActivityLine key={entry.id} entry={entry} />
            ))}
          </ol>
        )}

        {canComment(role) && (
          <form
            className="mt-3 space-y-2"
            onSubmit={(e) => {
              e.preventDefault();
              run(() => addComment(projectId, item.id, comment), () => setComment(""));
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
            <button
              type="submit"
              disabled={pending || !comment.trim()}
              className="rounded-lg bg-teal-700 px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50"
            >
              {pending ? "Saving…" : "Post comment"}
            </button>
          </form>
        )}
      </div>

      {editing && <ItemEditControls projectId={projectId} sheetId={sheetId} item={item} isFirst={isFirst} isLast={isLast} />}
    </div>
  );
}

function ReminderField({
  date,
  channel,
  disabled,
  onSave,
}: {
  date: string | null;
  channel: ReminderChannel | null;
  disabled: boolean;
  onSave: (date: string, channel: ReminderChannel) => void;
}) {
  const [value, setValue] = useState(date ?? "");
  const [via, setVia] = useState<ReminderChannel>(channel ?? "email");
  const changed = value !== (date ?? "") || (value !== "" && via !== (channel ?? "email"));
  return (
    <div>
      <span className="mb-1 block text-sm font-medium text-slate-700">Reminder</span>
      <div className="flex gap-2">
        <input
          type="date"
          value={value}
          disabled={disabled}
          onChange={(e) => setValue(e.target.value)}
          aria-label="Reminder date"
          className="min-w-0 flex-1 rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-base disabled:bg-slate-50"
        />
        <select
          value={via}
          disabled={disabled}
          onChange={(e) => setVia(e.target.value as ReminderChannel)}
          aria-label="Reminder by"
          className="rounded-lg border border-slate-300 bg-white px-2 py-2.5 text-base disabled:bg-slate-50"
        >
          <option value="email">Email</option>
          <option value="text">Text</option>
        </select>
        {changed && (
          <button
            type="button"
            disabled={disabled}
            onClick={() => onSave(value, via)}
            className="rounded-lg border border-teal-700 px-3 text-sm font-medium text-teal-800"
          >
            Save
          </button>
        )}
      </div>
      <span className="mt-1 block text-xs text-slate-500">
        {date ? `Set for ${formatNzDate(date)} by ${channel === "text" ? "text" : "email"}. ` : ""}Sending reminders is coming soon.
      </span>
    </div>
  );
}

function describe(entry: Activity): string {
  const status = (value: string | null) => QA_STATUS_LABELS[(value ?? "not_started") as QaStatus] ?? value;
  switch (entry.kind) {
    case "status":
      return `changed the status from ${status(entry.oldValue)} to ${status(entry.newValue)}`;
    case "assigned":
      return entry.newValue ? `assigned it to ${entry.newValue}` : `removed the assignee (${entry.oldValue ?? "no one"})`;
    case "reminder": {
      if (!entry.newValue) return "cleared the reminder";
      const [date, channel] = entry.newValue.split(" ");
      return `set a reminder for ${formatNzDate(date)} by ${channel === "text" ? "text" : "email"}`;
    }
    case "created":
      return "added this item";
    case "edited":
      return `edited the ${entry.newValue}`;
    case "removed":
      return "removed this item";
    default:
      return entry.kind;
  }
}

function ActivityLine({ entry }: { entry: Activity }) {
  if (entry.type === "comment") {
    return (
      <li className="rounded-lg bg-white p-3 text-sm shadow-sm ring-1 ring-slate-200">
        <p className="whitespace-pre-wrap text-slate-900">{entry.body}</p>
        <p className="mt-1 text-xs text-slate-500">
          {entry.who} · {formatNzDateTime(entry.at)}
        </p>
      </li>
    );
  }
  const isFail = entry.kind === "status" && entry.newValue === "fail";
  return (
    <li className={`text-sm ${isFail ? "font-medium text-red-800" : "text-slate-600"}`}>
      {entry.who} {describe(entry)} · <span className="text-xs">{formatNzDateTime(entry.at)}</span>
    </li>
  );
}
