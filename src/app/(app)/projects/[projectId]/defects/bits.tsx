import { formatNzDate, formatShortDate } from "@/lib/format";
import { DEFECT_PRIORITY_LABELS, DEFECT_STATUS_LABELS, type DefectPriority, type DefectStatus } from "@/lib/defects/rules";
import type { DefectActivity } from "./actions";

const STATUS_STYLES: Record<DefectStatus, string> = {
  open: "bg-red-100 text-red-800",
  fixed: "bg-amber-100 text-amber-900",
  closed: "bg-teal-100 text-teal-900",
};

export function DefectStatusPill({ status }: { status: DefectStatus }) {
  return (
    <span className={`inline-block whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-medium ${STATUS_STYLES[status]}`}>
      {DEFECT_STATUS_LABELS[status]}
    </span>
  );
}

export function PriorityBadge({ priority }: { priority: DefectPriority }) {
  if (priority === "normal") return null;
  return (
    <span
      className={`inline-block rounded px-1.5 py-0.5 text-xs font-medium ${
        priority === "high" ? "bg-red-600 text-white" : "bg-slate-100 text-slate-600"
      }`}
    >
      {DEFECT_PRIORITY_LABELS[priority]}
    </span>
  );
}

export function OverdueBadge() {
  return <span className="inline-block rounded bg-red-50 px-1.5 py-0.5 text-xs font-semibold text-red-800 ring-1 ring-red-200">Overdue</span>;
}

// "Due 4 Dec"
export function dueText(due: string | null): string | null {
  return due ? `Due ${formatShortDate(due)}` : null;
}

const FIELD_LABELS: Record<string, string> = {
  description: "description",
  level: "level",
  zone: "zone or room",
  priority: "priority",
  due_date: "due date",
  walk: "walk",
};

function fieldValue(field: string | null, value: string | null): string {
  if (!value) return "nothing";
  if (field === "priority") return DEFECT_PRIORITY_LABELS[value as DefectPriority] ?? value;
  if (field === "due_date") return formatNzDate(value);
  return `"${value}"`;
}

// One line of a defect's history, e.g. "reopened it: Still chipped at the bottom."
export function describeDefectEvent(e: DefectActivity): string {
  switch (e.kind) {
    case "created":
      return `logged this defect${e.newValue ? ` for ${e.newValue}` : ""}`;
    case "edited":
      return `changed the ${FIELD_LABELS[e.field ?? ""] ?? e.field} from ${fieldValue(e.field, e.oldValue)} to ${fieldValue(e.field, e.newValue)}`;
    case "trade":
      return `changed the trade from ${e.oldValue} to ${e.newValue}`;
    case "status": {
      const note = e.note ? `: ${e.note}` : "";
      if (e.newValue === "fixed") return `marked it fixed${note}`;
      if (e.newValue === "closed") return `closed it${note}`;
      return `reopened it${note}`;
    }
    case "photo_added":
      return e.newValue === "fix" ? "added a photo of the fix" : "added a photo";
    case "photo_linked":
      return "linked a photo from the QA item";
    case "photo_removed":
      return `removed a photo: "${e.note}"`;
    case "sent":
      return `sent it to ${e.newValue} (list of ${e.note} ${e.note === "1" ? "defect" : "defects"})`;
    case "removed":
      return `removed this defect: "${e.note}"`;
    default:
      return e.kind;
  }
}
