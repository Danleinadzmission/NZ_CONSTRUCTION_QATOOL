// Defect rules the screens use: who can do what, overdue, counts, filters, markup.
import { describe, expect, it } from "vitest";
import {
  closedPercent,
  countDefects,
  filterDefects,
  isDefectOverdue,
  locationLabel,
  sendable,
  statusActions,
  walkName,
} from "@/lib/defects/rules";
import { arrowHead, circleFromDrag, isTooSmall, lineWidth } from "@/lib/photos/markup";

const to = (actions: ReturnType<typeof statusActions>) => actions.map((a) => a.to);

describe("who can change a defect's status", () => {
  it("the trade's subcontractor can only mark an open defect fixed, and needs a photo", () => {
    expect(statusActions("trade", "open")).toEqual([{ to: "fixed", label: "Mark fixed", needsPhoto: true, needsNote: false }]);
    expect(statusActions("trade", "fixed")).toEqual([]);
    expect(statusActions("trade", "closed")).toEqual([]);
  });

  it("site staff mark fixed (no photo needed), close and reopen; reopening needs a note", () => {
    expect(to(statusActions("staff", "open"))).toEqual(["fixed", "closed"]);
    expect(statusActions("staff", "open")[0].needsPhoto).toBe(false);
    expect(to(statusActions("staff", "fixed"))).toEqual(["closed", "open"]);
    expect(statusActions("staff", "fixed").find((a) => a.to === "open")?.needsNote).toBe(true);
    expect(to(statusActions("staff", "closed"))).toEqual(["open"]);
  });

  it("viewers only read", () => {
    for (const s of ["open", "fixed", "closed"] as const) expect(statusActions("viewer", s)).toEqual([]);
  });
});

describe("overdue", () => {
  const today = "2026-12-04";
  it("is overdue when the due date is before today (NZ) and it isn't closed", () => {
    expect(isDefectOverdue({ due_date: "2026-12-03", status: "open" }, today)).toBe(true);
    expect(isDefectOverdue({ due_date: "2026-12-03", status: "fixed" }, today)).toBe(true);
    expect(isDefectOverdue({ due_date: "2026-12-03", status: "closed" }, today)).toBe(false);
  });
  it("isn't overdue on the due date itself, or with no due date", () => {
    expect(isDefectOverdue({ due_date: "2026-12-04", status: "open" }, today)).toBe(false);
    expect(isDefectOverdue({ due_date: null, status: "open" }, today)).toBe(false);
  });
});

describe("counts, filters and sending", () => {
  const today = "2026-12-04";
  const base = { level: "L3", zone: "Corridor", priority: "normal" as const, walk_id: null, due_date: null };
  const defects = [
    { ...base, id: "a", project_trade_id: "plumber", status: "open" as const, due_date: "2026-12-01" },
    { ...base, id: "b", project_trade_id: "plumber", status: "fixed" as const },
    { ...base, id: "c", project_trade_id: "sparky", status: "closed" as const, zone: "Apartment 301" },
    { ...base, id: "d", project_trade_id: "sparky", status: "open" as const, priority: "high" as const, walk_id: "w1" },
  ];

  it("the tiles: open, fixed, closed and overdue", () => {
    expect(countDefects(defects, today)).toEqual({ open: 2, fixed: 1, closed: 1, overdue: 1, total: 4 });
    expect(closedPercent(countDefects(defects, today))).toBe(25);
    expect(closedPercent(countDefects([], today))).toBe(0);
  });

  it("filters combine", () => {
    const f = { trade: null, level: null, zone: null, status: null, priority: null, walk: null };
    expect(filterDefects(defects, { ...f, trade: "sparky" }, today).map((d) => d.id)).toEqual(["c", "d"]);
    expect(filterDefects(defects, { ...f, trade: "sparky", status: "open" }, today).map((d) => d.id)).toEqual(["d"]);
    expect(filterDefects(defects, { ...f, status: "overdue" }, today).map((d) => d.id)).toEqual(["a"]);
    expect(filterDefects(defects, { ...f, zone: "Apartment 301" }, today).map((d) => d.id)).toEqual(["c"]);
    expect(filterDefects(defects, { ...f, priority: "high", walk: "w1" }, today).map((d) => d.id)).toEqual(["d"]);
  });

  it("a normal send has everything not closed; open only leaves out fixed ones", () => {
    const plumber = defects.filter((d) => d.project_trade_id === "plumber");
    expect(sendable(plumber, false)).toBe(2);
    expect(sendable(plumber, true)).toBe(1);
  });

  it("labels", () => {
    expect(locationLabel({ level: "L3", zone: "Apartment 301" })).toBe("L3 · Apartment 301");
    expect(locationLabel({ level: null, zone: "Stair 2" })).toBe("Stair 2");
    expect(walkName("L3", "2026-12-02")).toBe("Level 3 walk, 2 Dec");
    expect(walkName("Basement", "2026-12-02")).toBe("Basement walk, 2 Dec");
    expect(walkName(null, "2026-12-02")).toBe("Site walk, 2 Dec");
  });
});

describe("photo markup", () => {
  it("dragging across something circles it, centred halfway along the drag", () => {
    const c = circleFromDrag([0.2, 0.5], [0.6, 0.5], 1000, 500);
    expect(c).toMatchObject({ type: "circle", x: 0.4, y: 0.5 });
    if (c.type === "circle") expect(c.r).toBeCloseTo(0.4); // 400px drag / 2 / 500px short side
  });

  it("arrowheads point back from the tip", () => {
    const [a, b] = arrowHead(0, 0, 100, 0, 10);
    expect(a[0]).toBeLessThan(100);
    expect(b[0]).toBeLessThan(100);
    expect(a[1]).toBeCloseTo(-b[1]);
  });

  it("ignores taps; line width scales with the photo", () => {
    expect(isTooSmall({ type: "circle", x: 0.5, y: 0.5, r: 0.001 })).toBe(true);
    expect(isTooSmall({ type: "arrow", x1: 0.1, y1: 0.1, x2: 0.4, y2: 0.4 })).toBe(false);
    expect(isTooSmall({ type: "line", points: [[0.1, 0.1]] })).toBe(true);
    expect(lineWidth(2000, 1500)).toBe(12);
    expect(lineWidth(200, 150)).toBe(3);
  });
});
