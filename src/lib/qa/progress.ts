import type { QaStatus } from "../types";

export type Progress = {
  total: number;
  done: number; // Pass + N/A
  fails: number;
  inProgress: number;
  open: number; // Fail + In progress: the "open items"
  percent: number; // 0–100, rounded down so 99.9% never shows as 100%
};

type ItemForProgress = { status: QaStatus; removed_at?: string | null };

// Rolls a list of items up into progress numbers. Works the same for a section,
// a sheet, a project or any filtered list: pass in the items you want counted.
// Pass and N/A count as done. Removed items are ignored.
export function rollUp(items: ItemForProgress[]): Progress {
  let total = 0;
  let done = 0;
  let fails = 0;
  let inProgress = 0;
  for (const item of items) {
    if (item.removed_at) continue;
    total++;
    if (item.status === "pass" || item.status === "na") done++;
    if (item.status === "fail") fails++;
    if (item.status === "in_progress") inProgress++;
  }
  return {
    total,
    done,
    fails,
    inProgress,
    open: fails + inProgress,
    percent: total === 0 ? 0 : Math.floor((done / total) * 100),
  };
}

// Groups items by a key (e.g. section_id or sheet_id) and rolls up each group.
export function rollUpBy<T extends ItemForProgress>(items: T[], key: (item: T) => string): Map<string, Progress> {
  const groups = new Map<string, T[]>();
  for (const item of items) {
    const k = key(item);
    groups.set(k, [...(groups.get(k) ?? []), item]);
  }
  const result = new Map<string, Progress>();
  for (const [k, group] of groups) result.set(k, rollUp(group));
  return result;
}
