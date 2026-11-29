// Open items: the default "needs action" view, grouping by sheet and filters.
import { describe, expect, it } from "vitest";
import { type OpenFilters, type OpenItem, filterOpenItems, groupBySheet, needsAction, parseOpenStatus } from "@/lib/qa/open-items";

const now = new Date("2026-12-04T00:00:00Z");
const past = "2026-12-03T18:00:00Z";
const future = "2026-12-10T18:00:00Z";

let n = 0;
const item = (over: Partial<OpenItem>): OpenItem => ({
  id: `i${++n}`,
  sheet_id: "slab",
  sheet_name: "Ground floor slab",
  level_zone: "Ground floor",
  sheet_trade_id: "reo",
  section_position: 1,
  position: n,
  title: `Item ${n}`,
  requirement: null,
  source: null,
  status: "not_started",
  is_hold_point: false,
  reminder_due_at: null,
  assigned_user_id: null,
  assigned_trade_id: null,
  trade_id: null,
  ...over,
});

const defaults: OpenFilters = { status: "needs_action", trade: null, level: null, person: null, mine: false, q: "" };
const me = { id: "sina", tradeIds: [] as string[] };
const titles = (items: OpenItem[]) => items.map((i) => i.title);

describe("needs action (the default)", () => {
  const fail = item({ title: "Fail", status: "fail" });
  const inProgress = item({ title: "In progress", status: "in_progress" });
  const overdue = item({ title: "Overdue", status: "in_progress", reminder_due_at: past });
  const hold = item({ title: "Hold point", is_hold_point: true });
  const notStarted = item({ title: "Not started" });
  const pass = item({ title: "Pass", status: "pass" });
  const na = item({ title: "N/A", status: "na" });
  const passedHold = item({ title: "Passed hold point", status: "pass", is_hold_point: true });
  const all = [fail, inProgress, overdue, hold, notStarted, pass, na, passedHold];

  it("is Fail, In progress, overdue, and hold points not yet done; not Pass, N/A or plain Not started", () => {
    expect(titles(filterOpenItems(all, defaults, me, now))).toEqual(["Fail", "In progress", "Overdue", "Hold point"]);
    expect(needsAction(item({ status: "fail", reminder_due_at: future }), now)).toBe(true);
  });

  it("Pass and N/A only show when the status filter asks for them", () => {
    expect(titles(filterOpenItems(all, { ...defaults, status: "pass" }, me, now))).toEqual(["Pass", "Passed hold point"]);
    expect(titles(filterOpenItems(all, { ...defaults, status: "na" }, me, now))).toEqual(["N/A"]);
    expect(filterOpenItems(all, { ...defaults, status: "any" }, me, now)).toHaveLength(all.length);
    expect(titles(filterOpenItems(all, { ...defaults, status: "overdue" }, me, now))).toEqual(["Overdue"]);
  });

  it("an unknown status means the default", () => {
    expect(parseOpenStatus(undefined)).toBe("needs_action");
    expect(parseOpenStatus("bogus")).toBe("needs_action");
    expect(parseOpenStatus("fail")).toBe("fail");
  });
});

describe("grouping by sheet", () => {
  it("one group per sheet, by name, with counts, fails and items in sheet order", () => {
    const items = [
      item({ title: "Slab B", sheet_id: "slab", status: "fail", section_position: 2, position: 1 }),
      item({ title: "Slab A", sheet_id: "slab", status: "in_progress", section_position: 1, position: 5 }),
      item({ title: "Drain A", sheet_id: "drain", sheet_name: "Drainage", level_zone: "Ground", status: "fail" }),
    ];
    const groups = groupBySheet(items);
    expect(groups.map((g) => [g.name, g.level, g.items.length, g.fails])).toEqual([
      ["Drainage", "Ground", 1, 1],
      ["Ground floor slab", "Ground floor", 2, 1],
    ]);
    expect(titles(groups[1].items)).toEqual(["Slab A", "Slab B"]);
  });

  it("sheets with nothing open don't appear", () => {
    const items = [item({ sheet_id: "done", sheet_name: "Roof", status: "pass" }), item({ sheet_id: "slab", status: "fail" })];
    const groups = groupBySheet(filterOpenItems(items, defaults, me, now));
    expect(groups.map((g) => g.name)).toEqual(["Ground floor slab"]);
    expect(groupBySheet([])).toEqual([]);
  });
});

describe("filters combine", () => {
  const items = [
    item({ title: "Cover to mesh", status: "fail", assigned_user_id: "sina", searchExtra: "Reo / Steelfix Ironclad Reo Sina Site" }),
    item({ title: "Conduits", status: "fail", sheet_trade_id: "sparky", assigned_trade_id: "sparky", searchExtra: "Electrician Sparkline Electrical" }),
    item({ title: "Pipe grades", status: "in_progress", sheet_id: "drain", sheet_name: "Drainage", level_zone: "Ground", assigned_user_id: "mike", requirement: "1:60 min" }),
    item({ title: "Old pass", status: "pass", assigned_user_id: "sina" }),
  ];

  it("person, trade and level", () => {
    expect(titles(filterOpenItems(items, { ...defaults, person: "sina" }, me, now))).toEqual(["Cover to mesh"]);
    expect(titles(filterOpenItems(items, { ...defaults, trade: "sparky" }, me, now))).toEqual(["Conduits"]);
    expect(titles(filterOpenItems(items, { ...defaults, level: "Ground" }, me, now))).toEqual(["Pipe grades"]);
    expect(titles(filterOpenItems(items, { ...defaults, person: "sina", status: "any" }, me, now))).toEqual(["Cover to mesh", "Old pass"]);
    expect(filterOpenItems(items, { ...defaults, person: "sina", level: "Ground" }, me, now)).toEqual([]);
  });

  it("My items: assigned to me, or to my trade for a subcontractor", () => {
    expect(titles(filterOpenItems(items, { ...defaults, mine: true }, me, now))).toEqual(["Cover to mesh"]);
    const sparky = { id: "tama", tradeIds: ["sparky"] };
    expect(titles(filterOpenItems(items, { ...defaults, mine: true }, sparky, now))).toEqual(["Conduits"]);
  });

  it("search: item, requirement, sheet, company and person, every word, any case", () => {
    expect(titles(filterOpenItems(items, { ...defaults, q: "sparkline" }, me, now))).toEqual(["Conduits"]);
    expect(titles(filterOpenItems(items, { ...defaults, q: "1:60" }, me, now))).toEqual(["Pipe grades"]);
    expect(titles(filterOpenItems(items, { ...defaults, q: "drainage" }, me, now))).toEqual(["Pipe grades"]);
    expect(titles(filterOpenItems(items, { ...defaults, q: "SINA mesh" }, me, now))).toEqual(["Cover to mesh"]);
    expect(filterOpenItems(items, { ...defaults, q: "sina drainage" }, me, now)).toEqual([]);
    expect(titles(filterOpenItems(items, { ...defaults, q: "sparkline", trade: "sparky", mine: true }, { id: "x", tradeIds: ["sparky"] }, now))).toEqual(["Conduits"]);
  });
});
