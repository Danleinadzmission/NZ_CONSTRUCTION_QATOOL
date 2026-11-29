import { formatNzDate } from "../format";
import type { QaStatus } from "../types";

export const QA_STATUS_LABELS: Record<QaStatus, string> = {
  not_started: "Not started",
  in_progress: "In progress",
  pass: "Pass",
  fail: "Fail",
  na: "N/A",
};

export const QA_STATUSES: QaStatus[] = ["not_started", "in_progress", "pass", "fail", "na"];

// What the current person can do on a project's QA sheets.
//   manager: admin or construction manager. Can also edit, add and remove items.
//   staff: site or H&S manager. Any status, assign, reminders.
//   subcontractor: comment, and Not started <-> In progress only.
//   viewer: read only.
export type QaRole = "manager" | "staff" | "subcontractor" | "viewer";

// Tapping the selected status again clears it back to Not started.
export function nextStatus(current: QaStatus, tapped: QaStatus): QaStatus {
  return current === tapped ? "not_started" : tapped;
}

// Mirrors the database rule (guard_qa_item_update) so the app can grey out
// what the database would refuse anyway.
export function canChangeStatus(role: QaRole, from: QaStatus, to: QaStatus): boolean {
  if (from === to) return true;
  if (role === "manager" || role === "staff") return true;
  if (role === "subcontractor") {
    const open = ["not_started", "in_progress"];
    return open.includes(from) && open.includes(to);
  }
  return false;
}

export function canAssign(role: QaRole): boolean {
  return role === "manager" || role === "staff";
}

export function canComment(role: QaRole): boolean {
  return role !== "viewer";
}

export function canEditItems(role: QaRole): boolean {
  return role === "manager";
}

// "Failed 4 Dec, resolved 5 Dec", "Failed 4 Dec" (still failed or reopened), or null.
export function failSummary(item: {
  status: QaStatus;
  first_failed_at: string | null;
  last_failed_at: string | null;
  status_changed_at: string | null;
}): string | null {
  if (!item.first_failed_at) return null;
  const first = formatNzDate(new Date(item.first_failed_at));
  const last = item.last_failed_at ? formatNzDate(new Date(item.last_failed_at)) : first;
  const failed = last !== first ? `Failed ${first} and ${last}` : `Failed ${first}`;
  if ((item.status === "pass" || item.status === "na") && item.status_changed_at) {
    return `${failed}, resolved ${formatNzDate(new Date(item.status_changed_at))}`;
  }
  return failed;
}
