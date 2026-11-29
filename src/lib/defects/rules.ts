// Defect rules shared by the screens and the tests. The database enforces the
// same rules (set_defect_status in the defects migration); these decide which
// buttons to show.

export type DefectStatus = "open" | "fixed" | "closed";
export type DefectPriority = "low" | "normal" | "high";

export const DEFECT_STATUSES: DefectStatus[] = ["open", "fixed", "closed"];
export const DEFECT_PRIORITIES: DefectPriority[] = ["high", "normal", "low"];

export const DEFECT_STATUS_LABELS: Record<DefectStatus, string> = {
  open: "Open",
  fixed: "Fixed (awaiting check)",
  closed: "Closed",
};

export const DEFECT_PRIORITY_LABELS: Record<DefectPriority, string> = { low: "Low", normal: "Normal", high: "High" };

// staff: admins and construction, site and H&S managers. trade: the subcontractor
// whose trade the defect is for. Everyone else who can see it only reads.
export type DefectRole = "staff" | "trade" | "viewer";

export type StatusAction = { to: DefectStatus; label: string; needsPhoto: boolean; needsNote: boolean };

export function statusActions(role: DefectRole, status: DefectStatus): StatusAction[] {
  if (role === "viewer") return [];
  if (role === "trade") {
    return status === "open" ? [{ to: "fixed", label: "Mark fixed", needsPhoto: true, needsNote: false }] : [];
  }
  if (status === "open") {
    return [
      { to: "fixed", label: "Mark fixed", needsPhoto: false, needsNote: false },
      { to: "closed", label: "Close", needsPhoto: false, needsNote: false },
    ];
  }
  if (status === "fixed") {
    return [
      { to: "closed", label: "Close", needsPhoto: false, needsNote: false },
      { to: "open", label: "Reopen", needsPhoto: false, needsNote: true },
    ];
  }
  return [{ to: "open", label: "Reopen", needsPhoto: false, needsNote: true }];
}

// Overdue: the due date (an NZ date) is before today (NZ) and it isn't closed.
export function isDefectOverdue(defect: { due_date: string | null; status: DefectStatus }, today: string): boolean {
  return defect.due_date !== null && defect.status !== "closed" && defect.due_date < today;
}

export type DefectCounts = { open: number; fixed: number; closed: number; overdue: number; total: number };

export function countDefects(defects: { due_date: string | null; status: DefectStatus }[], today: string): DefectCounts {
  const counts: DefectCounts = { open: 0, fixed: 0, closed: 0, overdue: 0, total: defects.length };
  for (const d of defects) {
    counts[d.status]++;
    if (isDefectOverdue(d, today)) counts.overdue++;
  }
  return counts;
}

// Closed out of everything: the "By trade" progress bar.
export function closedPercent(counts: DefectCounts): number {
  return counts.total === 0 ? 0 : Math.round((counts.closed / counts.total) * 100);
}

export type DefectFilters = {
  trade: string | null;
  level: string | null;
  zone: string | null;
  status: DefectStatus | "overdue" | null;
  priority: DefectPriority | null;
  walk: string | null;
};

type Filterable = {
  project_trade_id: string;
  level: string | null;
  zone: string | null;
  status: DefectStatus;
  priority: DefectPriority;
  walk_id: string | null;
  due_date: string | null;
};

export function filterDefects<T extends Filterable>(defects: T[], f: DefectFilters, today: string): T[] {
  return defects.filter(
    (d) =>
      (!f.trade || d.project_trade_id === f.trade) &&
      (!f.level || d.level === f.level) &&
      (!f.zone || d.zone === f.zone) &&
      (!f.priority || d.priority === f.priority) &&
      (!f.walk || d.walk_id === f.walk) &&
      (!f.status || (f.status === "overdue" ? isDefectOverdue(d, today) : d.status === f.status)),
  );
}

// "L3 · Apartment 301"
export function locationLabel(d: { level: string | null; zone: string | null }): string {
  return [d.level, d.zone].filter(Boolean).join(" · ");
}

// What a send will include: everything not closed, or only open ones.
export function sendable(defects: { status: DefectStatus }[], openOnly: boolean): number {
  return defects.filter((d) => d.status === "open" || (!openOnly && d.status === "fixed")).length;
}

// Default walk name: "Level 3 walk, 2 Dec"
export function walkName(level: string | null, day: string): string {
  const [, m, d] = day.split("-").map(Number);
  const month = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"][m - 1];
  const where = level ? (/^l\d+$/i.test(level) ? `Level ${level.slice(1)}` : level) : "Site";
  return `${where} walk, ${d} ${month}`;
}
