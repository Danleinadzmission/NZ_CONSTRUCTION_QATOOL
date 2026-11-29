// Open items: what needs action on a project, filtered and grouped by sheet.
// Plain functions, so they're easy to test.
import { isOverdue } from "../time/nz";
import type { QaStatus } from "../types";
import { filterItems } from "./filters";

export type OpenStatusFilter = "needs_action" | "any" | "not_started" | "in_progress" | "fail" | "overdue" | "pass" | "na";

export const OPEN_STATUS_FILTERS: { value: OpenStatusFilter; label: string }[] = [
  { value: "needs_action", label: "Needs action" },
  { value: "any", label: "Any status" },
  { value: "not_started", label: "Not started" },
  { value: "in_progress", label: "In progress" },
  { value: "fail", label: "Fail" },
  { value: "overdue", label: "Overdue" },
  { value: "pass", label: "Pass" },
  { value: "na", label: "N/A" },
];

export function parseOpenStatus(value: unknown): OpenStatusFilter {
  return OPEN_STATUS_FILTERS.some((f) => f.value === value) ? (value as OpenStatusFilter) : "needs_action";
}

export type OpenItem = {
  id: string;
  sheet_id: string;
  sheet_name: string;
  level_zone: string | null;
  sheet_trade_id: string | null;
  section_position: number;
  position: number;
  title: string;
  requirement: string | null;
  source: string | null;
  status: QaStatus;
  is_hold_point: boolean;
  reminder_due_at: string | null;
  assigned_user_id: string | null;
  assigned_trade_id: string | null;
  trade_id: string | null;
  // Names to search by: trades and companies, and who it's assigned to.
  searchExtra?: string;
};

// Needs action: Fail, In progress, overdue, or a hold point that isn't done yet.
// (Hold point sign-off isn't built yet: "not signed off" means not Pass or N/A.)
export function needsAction(item: Pick<OpenItem, "status" | "is_hold_point" | "reminder_due_at">, now: Date): boolean {
  return (
    item.status === "fail" ||
    item.status === "in_progress" ||
    isOverdue(item, now) ||
    (item.is_hold_point && item.status !== "pass" && item.status !== "na")
  );
}

export function matchesOpenStatus(item: Pick<OpenItem, "status" | "is_hold_point" | "reminder_due_at">, status: OpenStatusFilter, now: Date): boolean {
  if (status === "needs_action") return needsAction(item, now);
  if (status === "any") return true;
  if (status === "overdue") return isOverdue(item, now);
  return item.status === status;
}

export type OpenFilters = {
  status: OpenStatusFilter;
  trade: string | null;
  level: string | null;
  person: string | null;
  mine: boolean;
  q: string;
};

// "Mine": assigned to me, or (for subcontractors) to my trade.
export function isMyItem(item: Pick<OpenItem, "assigned_user_id" | "assigned_trade_id">, me: { id: string; tradeIds: string[] }): boolean {
  return item.assigned_user_id === me.id || (item.assigned_trade_id !== null && me.tradeIds.includes(item.assigned_trade_id));
}

// Every word must appear in the item, its sheet, its trades or who it's assigned to.
export function matchesItemSearch(item: OpenItem, q: string): boolean {
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length === 0) return true;
  const haystack = [item.title, item.requirement, item.source, item.sheet_name, item.level_zone, item.searchExtra]
    .filter(Boolean)
    .join(" ")
    .toLowerCase();
  return words.every((w) => haystack.includes(w));
}

export function filterOpenItems<T extends OpenItem>(
  items: T[],
  f: OpenFilters,
  me: { id: string; tradeIds: string[] },
  now: Date,
): T[] {
  // Trade and level work as on the old list (filters.ts): the sheet's trade, the
  // item's own trade, or the trade it's assigned to.
  return filterItems(items, { statuses: [], tradeId: f.trade, level: f.level, people: f.person ? [f.person] : [] }).filter(
    (item) => matchesOpenStatus(item, f.status, now) && (!f.mine || isMyItem(item, me)) && matchesItemSearch(item, f.q),
  );
}

export type SheetGroup<T> = { sheetId: string; name: string; level: string | null; items: T[]; fails: number };

// One group per sheet that has items, by sheet name; items in sheet order.
export function groupBySheet<T extends OpenItem>(items: T[]): SheetGroup<T>[] {
  const groups = new Map<string, SheetGroup<T>>();
  for (const item of items) {
    const group = groups.get(item.sheet_id) ?? { sheetId: item.sheet_id, name: item.sheet_name, level: item.level_zone, items: [], fails: 0 };
    group.items.push(item);
    if (item.status === "fail") group.fails++;
    groups.set(item.sheet_id, group);
  }
  return [...groups.values()]
    .map((g) => ({ ...g, items: g.items.sort((a, b) => a.section_position - b.section_position || a.position - b.position) }))
    .sort((a, b) => a.name.localeCompare(b.name) || (a.level ?? "").localeCompare(b.level ?? ""));
}
