import { describe, expect, it } from "vitest";
import { currentProjectId } from "@/components/currentProject";
import { formatNzDate } from "@/lib/format";

describe("formatNzDate", () => {
  it("formats a database date in NZ style", () => {
    expect(formatNzDate("2026-12-04")).toBe("4 Dec 2026");
    expect(formatNzDate("2027-01-31")).toBe("31 Jan 2027");
  });

  it("formats a Date", () => {
    expect(formatNzDate(new Date(2026, 5, 9))).toBe("9 Jun 2026");
  });

  it("returns an empty string for empty or invalid values", () => {
    expect(formatNzDate(null)).toBe("");
    expect(formatNzDate("")).toBe("");
    expect(formatNzDate("not a date")).toBe("");
  });
});

describe("currentProjectId", () => {
  it("reads the project id from the URL", () => {
    expect(currentProjectId("/projects/abc-123")).toBe("abc-123");
    expect(currentProjectId("/projects/abc-123/sheets")).toBe("abc-123");
  });

  it("returns null outside a project", () => {
    expect(currentProjectId("/projects")).toBeNull();
    expect(currentProjectId("/projects/new")).toBeNull();
    expect(currentProjectId("/account")).toBeNull();
  });
});
