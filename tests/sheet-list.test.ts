// The QA sheets list filters and the new-sheet checks.
import { describe, expect, it } from "vitest";
import { rollUp } from "@/lib/qa/progress";
import {
  type SheetFilters,
  type SheetForList,
  filterSheets,
  isMySheet,
  matchesSearch,
  matchesStatus,
  parseSheetStatus,
  shortName,
  validateNewSheet,
} from "@/lib/qa/sheet-filters";

const items = (...statuses: ("not_started" | "in_progress" | "pass" | "fail" | "na")[]) => rollUp(statuses.map((status) => ({ status })));

const sheet = (over: Partial<SheetForList> & { id: string }): SheetForList & { id: string } => ({
  name: "Ground floor slab",
  level_zone: "Ground floor",
  project_trade_id: "t-reo",
  assigned_to: null,
  created_by: "mike",
  archived_at: null,
  progress: items("not_started"),
  tradeLabel: "Reo / Steelfix – Ironclad Reo",
  personName: null,
  creatorName: "Mike Manager",
  ...over,
});

const none: SheetFilters = { status: "any", trade: null, level: null, person: null, mine: false, q: "" };

describe("status", () => {
  it("defaults to Active", () => {
    expect(parseSheetStatus(undefined)).toBe("active");
    expect(parseSheetStatus("nonsense")).toBe("active");
    expect(parseSheetStatus("archived")).toBe("archived");
  });

  it("Active is not started, in progress or with a Fail; Complete is all Pass or N/A", () => {
    expect(matchesStatus({ archived_at: null, progress: items("not_started") }, "active")).toBe(true);
    expect(matchesStatus({ archived_at: null, progress: items("in_progress", "pass") }, "active")).toBe(true);
    expect(matchesStatus({ archived_at: null, progress: items("fail", "pass") }, "active")).toBe(true);
    expect(matchesStatus({ archived_at: null, progress: items("pass", "na") }, "active")).toBe(false);
    expect(matchesStatus({ archived_at: null, progress: items("pass", "na") }, "complete")).toBe(true);
    expect(matchesStatus({ archived_at: null, progress: items() }, "active")).toBe(true); // an empty sheet
  });

  it("archived sheets only show under Archived", () => {
    const archived = { archived_at: "2026-12-01T00:00:00Z", progress: items("fail") };
    expect(matchesStatus(archived, "active")).toBe(false);
    expect(matchesStatus(archived, "any")).toBe(false);
    expect(matchesStatus(archived, "archived")).toBe(true);
    expect(matchesStatus({ archived_at: null, progress: items("fail") }, "archived")).toBe(false);
  });
});

describe("My sheets", () => {
  it("is sheets assigned to me or created by me", () => {
    expect(isMySheet({ assigned_to: "sina", created_by: "mike" }, "sina")).toBe(true);
    expect(isMySheet({ assigned_to: null, created_by: "sina" }, "sina")).toBe(true);
    expect(isMySheet({ assigned_to: "mike", created_by: "mike" }, "sina")).toBe(false);
  });

  it("combines with the other filters", () => {
    const sheets = [
      sheet({ id: "a", assigned_to: "sina" }),
      sheet({ id: "b", created_by: "sina", level_zone: "Level 2" }),
      sheet({ id: "c" }),
    ];
    expect(filterSheets(sheets, { ...none, mine: true }, "sina").map((s) => s.id)).toEqual(["a", "b"]);
    expect(filterSheets(sheets, { ...none, mine: true, level: "Level 2" }, "sina").map((s) => s.id)).toEqual(["b"]);
    expect(filterSheets(sheets, { ...none, person: "sina" }, "mike").map((s) => s.id)).toEqual(["a"]);
  });
});

describe("search", () => {
  const s = sheet({ id: "a", tradeLabel: "Plumber – Kiwi Plumbing Ltd", personName: "Sina Site", level_zone: "Level 3" });
  it("matches the name, level, trade company and people's names, ignoring case", () => {
    expect(matchesSearch(s, "slab")).toBe(true);
    expect(matchesSearch(s, "level 3")).toBe(true);
    expect(matchesSearch(s, "kiwi plumbing")).toBe(true);
    expect(matchesSearch(s, "SINA")).toBe(true);
    expect(matchesSearch(s, "mike")).toBe(true); // the creator
    expect(matchesSearch(s, "roof")).toBe(false);
    expect(matchesSearch(s, "kiwi roof")).toBe(false); // every word must match
    expect(matchesSearch(s, "  ")).toBe(true);
  });
});

describe("names and new sheets", () => {
  it("shows the creator as first name and last initial", () => {
    expect(shortName("Sarah Mitchell")).toBe("Sarah M.");
    expect(shortName("Mere Te Ao Walker")).toBe("Mere W.");
    expect(shortName("Sina")).toBe("Sina");
    expect(shortName("sam@kiwi.test")).toBe("sam");
    expect(shortName(null)).toBe("someone");
  });

  it("needs a name, level or zone and trade", () => {
    expect(validateNewSheet({ name: "Slab", level_zone: "L1", project_trade_id: "t1" })).toBeNull();
    expect(validateNewSheet({ name: " ", level_zone: null, project_trade_id: null })).toEqual({
      name: "Give the sheet a name, e.g. Ground floor slab.",
      level_zone: "Add a level or zone, e.g. Level 3.",
      project_trade_id: "Pick the trade this sheet is for.",
    });
    expect(validateNewSheet({ name: "Slab", level_zone: "L1", project_trade_id: "" })).toEqual({
      project_trade_id: "Pick the trade this sheet is for.",
    });
  });
});
