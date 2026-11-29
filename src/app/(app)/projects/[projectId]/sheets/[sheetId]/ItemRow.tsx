"use client";

import { HoldPointBadge, StatusPill } from "@/components/qa/badges";
import { type QaRole, canChangeStatus, failSummary } from "@/lib/qa/status";
import type { QaItem, QaStatus } from "@/lib/types";

type Option = { value: string; label: string };

const BUTTONS: { status: QaStatus; label: string; on: string }[] = [
  { status: "pass", label: "Pass", on: "border-teal-700 bg-teal-700 text-white" },
  { status: "fail", label: "Fail", on: "border-red-600 bg-red-600 text-white" },
  { status: "na", label: "N/A", on: "border-slate-600 bg-slate-600 text-white" },
];

export function ItemRow({
  item,
  role,
  assignees,
  open,
  error,
  photoCount,
  onToggle,
  onStatus,
}: {
  item: QaItem;
  role: QaRole;
  assignees: Option[];
  open: boolean;
  error?: string;
  photoCount: number;
  onToggle: () => void;
  onStatus: (status: QaStatus) => void;
}) {
  const assignee = assignees.find(
    (a) => a.value === (item.assigned_user_id ? `user:${item.assigned_user_id}` : `trade:${item.assigned_trade_id}`),
  );
  const fails = failSummary(item);
  const details = [item.requirement, item.source].filter(Boolean).join(" · ");

  return (
    <div className="flex flex-col gap-3 px-4 py-3 sm:flex-row sm:items-center">
      <button type="button" onClick={onToggle} aria-expanded={open} className="min-w-0 flex-1 text-left">
        <span className="block font-medium text-slate-900">
          {item.title}
          {item.is_hold_point && <HoldPointBadge />}
        </span>
        {details && <span className="block text-sm text-slate-600">{details}</span>}
        <span className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500">
          {(item.status === "in_progress" || item.status === "not_started") && <StatusPill status={item.status} />}
          <span aria-label={`${item.comment_count} comments`}>💬 {item.comment_count}</span>
          <span aria-label={`${photoCount} photos`} data-testid="item-photo-count">📷 {photoCount}</span>
          {assignee && <span>→ {assignee.label}</span>}
          {fails && <span className={item.status === "fail" ? "text-red-700" : "text-slate-600"}>{fails}</span>}
        </span>
        {error && (
          <span role="alert" className="mt-1 block text-xs text-red-700">
            {error}
          </span>
        )}
      </button>

      <div className="grid grid-cols-3 gap-2 sm:w-64 sm:shrink-0" role="group" aria-label={`Status for ${item.title}`}>
        {BUTTONS.map((button) => {
          const selected = item.status === button.status;
          const allowed = canChangeStatus(role, item.status, selected ? "not_started" : button.status);
          return (
            <button
              key={button.status}
              type="button"
              aria-pressed={selected}
              disabled={!allowed}
              onClick={() => onStatus(button.status)}
              className={`rounded-lg border py-3 text-sm font-semibold disabled:cursor-not-allowed disabled:opacity-40 sm:py-2 ${
                selected ? button.on : "border-slate-300 bg-white text-slate-700 hover:bg-slate-100"
              }`}
            >
              {button.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}
