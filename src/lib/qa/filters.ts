import type { QaStatus } from "../types";

// Reads a URL search param that may appear once or many times (e.g. ?person=a&person=b).
export function many(value: string | string[] | undefined): string[] {
  if (value === undefined) return [];
  return Array.isArray(value) ? value : [value];
}

export type ItemFilters = {
  statuses: QaStatus[];
  tradeId: string | null; // matches the sheet's trade, the item's own trade, or the trade it's assigned to
  level: string | null;
  people: string[]; // assigned user ids
};

type FilterableItem = {
  status: QaStatus;
  sheet_trade_id: string | null;
  assigned_trade_id: string | null;
  trade_id?: string | null;
  assigned_user_id: string | null;
  level_zone: string | null;
};

// The team QA list filters. Each filter narrows the list; they combine.
export function filterItems<T extends FilterableItem>(items: T[], filters: ItemFilters): T[] {
  return items.filter(
    (item) =>
      (filters.statuses.length === 0 || filters.statuses.includes(item.status)) &&
      (!filters.tradeId ||
        item.sheet_trade_id === filters.tradeId ||
        item.trade_id === filters.tradeId ||
        item.assigned_trade_id === filters.tradeId) &&
      (!filters.level || item.level_zone === filters.level) &&
      (filters.people.length === 0 || (item.assigned_user_id !== null && filters.people.includes(item.assigned_user_id))),
  );
}
