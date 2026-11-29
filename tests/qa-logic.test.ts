import { describe, expect, it } from "vitest";
import { filterItems } from "@/lib/qa/filters";
import { rollUp, rollUpBy } from "@/lib/qa/progress";
import { canChangeStatus, failSummary, nextStatus } from "@/lib/qa/status";
import type { QaStatus } from "@/lib/types";

const item = (status: QaStatus, extra: Record<string, unknown> = {}) => ({ status, ...extra });

describe("progress roll-up", () => {
  it("counts Pass and N/A as done", () => {
    const p = rollUp([item("pass"), item("na"), item("fail"), item("in_progress"), item("not_started")]);
    expect(p).toEqual({ total: 5, done: 2, fails: 1, inProgress: 1, open: 2, percent: 40 });
  });

  it("ignores removed items", () => {
    const p = rollUp([item("pass"), item("not_started", { removed_at: "2026-12-01T00:00:00Z" })]);
    expect(p.total).toBe(1);
    expect(p.percent).toBe(100);
  });

  it("an empty sheet is 0%", () => {
    expect(rollUp([]).percent).toBe(0);
  });

  it("rounds down so an unfinished sheet never shows 100%", () => {
    const items = [...Array.from({ length: 199 }, () => item("pass")), item("fail")];
    expect(rollUp(items).percent).toBe(99);
  });

  it("rolls up from sections to the sheet to the project", () => {
    const items = [
      { status: "pass" as QaStatus, section_id: "s1", sheet_id: "a" },
      { status: "fail" as QaStatus, section_id: "s1", sheet_id: "a" },
      { status: "na" as QaStatus, section_id: "s2", sheet_id: "a" },
      { status: "not_started" as QaStatus, section_id: "s3", sheet_id: "b" },
    ];
    const bySection = rollUpBy(items, (i) => i.section_id);
    expect(bySection.get("s1")).toMatchObject({ total: 2, done: 1, fails: 1 });
    expect(bySection.get("s2")).toMatchObject({ total: 1, done: 1 });
    const bySheet = rollUpBy(items, (i) => i.sheet_id);
    expect(bySheet.get("a")).toMatchObject({ total: 3, done: 2, fails: 1, percent: 66 });
    expect(bySheet.get("b")).toMatchObject({ total: 1, done: 0 });
    // The project total matches the sum of its sheets.
    const project = rollUp(items);
    const sheets = [...bySheet.values()];
    expect(project.total).toBe(sheets.reduce((n, p) => n + p.total, 0));
    expect(project.done).toBe(sheets.reduce((n, p) => n + p.done, 0));
  });
});

describe("status rules", () => {
  it("tapping the selected status again clears it", () => {
    expect(nextStatus("pass", "pass")).toBe("not_started");
    expect(nextStatus("fail", "pass")).toBe("pass");
    expect(nextStatus("not_started", "fail")).toBe("fail");
  });

  it("managers and site staff can set any status", () => {
    for (const role of ["manager", "staff"] as const) {
      expect(canChangeStatus(role, "not_started", "pass")).toBe(true);
      expect(canChangeStatus(role, "fail", "pass")).toBe(true);
    }
  });

  it("subcontractors can only move between Not started and In progress", () => {
    expect(canChangeStatus("subcontractor", "not_started", "in_progress")).toBe(true);
    expect(canChangeStatus("subcontractor", "in_progress", "not_started")).toBe(true);
    expect(canChangeStatus("subcontractor", "in_progress", "pass")).toBe(false);
    expect(canChangeStatus("subcontractor", "not_started", "fail")).toBe(false);
    expect(canChangeStatus("subcontractor", "fail", "in_progress")).toBe(false);
  });

  it("viewers can't change anything", () => {
    expect(canChangeStatus("viewer", "not_started", "in_progress")).toBe(false);
  });

  it("describes fails, including after they're resolved", () => {
    const base = { first_failed_at: "2026-12-03T20:00:00Z", last_failed_at: "2026-12-03T20:00:00Z" };
    expect(failSummary({ ...base, status: "fail", status_changed_at: "2026-12-03T20:00:00Z" })).toBe("Failed 4 Dec 2026");
    expect(failSummary({ ...base, status: "pass", status_changed_at: "2026-12-04T21:00:00Z" })).toBe(
      "Failed 4 Dec 2026, resolved 5 Dec 2026",
    );
    expect(
      failSummary({ status: "not_started", first_failed_at: null, last_failed_at: null, status_changed_at: null }),
    ).toBeNull();
  });
});

describe("Item filters (trade, level, person)", () => {
  const items = [
    { id: 1, status: "fail" as QaStatus, sheet_trade_id: "reo", assigned_trade_id: null, assigned_user_id: "mike", level_zone: "GF" },
    { id: 2, status: "pass" as QaStatus, sheet_trade_id: "reo", assigned_trade_id: null, assigned_user_id: "sina", level_zone: "GF" },
    { id: 3, status: "fail" as QaStatus, sheet_trade_id: null, assigned_trade_id: "sparky", assigned_user_id: null, level_zone: "L1" },
    { id: 4, status: "in_progress" as QaStatus, sheet_trade_id: null, assigned_trade_id: null, assigned_user_id: "sina", level_zone: "L1" },
  ];
  const none = { statuses: [], tradeId: null, level: null, people: [] };
  const ids = (list: typeof items) => list.map((i) => i.id);

  it("filters by one or more people", () => {
    expect(ids(filterItems(items, { ...none, people: ["sina"] }))).toEqual([2, 4]);
    expect(ids(filterItems(items, { ...none, people: ["sina", "mike"] }))).toEqual([1, 2, 4]);
  });

  it("combines person, status, trade and level", () => {
    expect(ids(filterItems(items, { ...none, people: ["sina"], statuses: ["in_progress"] }))).toEqual([4]);
    expect(ids(filterItems(items, { ...none, tradeId: "sparky" }))).toEqual([3]);
    expect(ids(filterItems(items, { ...none, statuses: ["fail"], level: "GF" }))).toEqual([1]);
  });
});
