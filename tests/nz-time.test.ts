// NZ time for reminders: NZDT and NZST, the two daylight saving changeover days,
// the quick picks, and the Overdue / Due today rules.
import { describe, expect, it } from "vitest";
import {
  addDays,
  formatReminderTime,
  formatShortDateTime,
  isDueToday,
  isOverdue,
  nzDate,
  nzToUtc,
  quickPicks,
} from "@/lib/time/nz";

// A moment given as NZ wall-clock time, for readable test inputs.
const nz = (date: string, time: string) => nzToUtc(date, time).at;

describe("NZ date and time to a real moment", () => {
  it("uses NZDT (UTC+13) in summer", () => {
    expect(nz("2026-12-04", "07:00").toISOString()).toBe("2026-12-03T18:00:00.000Z");
  });

  it("uses NZST (UTC+12) in winter", () => {
    expect(nz("2026-07-01", "07:00").toISOString()).toBe("2026-06-30T19:00:00.000Z");
  });

  it("moves a time in the skipped hour when daylight saving starts (27 Sep 2026) an hour later", () => {
    const result = nzToUtc("2026-09-27", "02:30");
    expect(result.adjusted).toBe(true);
    expect(result.at.toISOString()).toBe("2026-09-26T14:30:00.000Z"); // 3:30am NZDT
    expect(formatReminderTime(result.at, new Date("2026-09-01T00:00:00Z"))).toBe("Sun 27 Sep, 3:30am");
  });

  it("handles the times either side of the skipped hour", () => {
    expect(nz("2026-09-27", "01:59").toISOString()).toBe("2026-09-26T13:59:00.000Z"); // NZST
    expect(nz("2026-09-27", "03:00").toISOString()).toBe("2026-09-26T14:00:00.000Z"); // NZDT
    expect(nzToUtc("2026-09-27", "03:00").adjusted).toBe(false);
  });

  it("picks the first 2:30am on the day daylight saving ends (5 Apr 2026), when it happens twice", () => {
    const result = nzToUtc("2026-04-05", "02:30");
    expect(result.adjusted).toBe(false);
    expect(result.at.toISOString()).toBe("2026-04-04T13:30:00.000Z"); // still NZDT
    expect(nz("2026-04-05", "03:30").toISOString()).toBe("2026-04-04T15:30:00.000Z"); // NZST by then
  });

  it("gives the NZ date of a moment, not the UTC one", () => {
    expect(nzDate(new Date("2026-12-03T12:30:00Z"))).toBe("2026-12-04"); // 1:30am NZDT
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(addDays("2026-02-28", 1)).toBe("2026-03-01");
  });
});

describe("reminder quick picks", () => {
  const labels = (now: Date) => quickPicks(now).map((p) => `${p.label}: ${formatReminderTime(p.at, now)}`);

  it("from a Wednesday morning", () => {
    expect(labels(nz("2026-12-02", "10:00"))).toEqual([
      "Tomorrow 7am: Thu 3 Dec, 7:00am",
      "In 2 days: Fri 4 Dec, 7:00am",
      "Next Monday 7am: Mon 7 Dec, 7:00am",
    ]);
  });

  it("on a Monday, next Monday is a week away", () => {
    expect(labels(nz("2026-12-07", "10:00"))[2]).toBe("Next Monday 7am: Mon 14 Dec, 7:00am");
  });

  it("goes by the NZ day, even when it's still yesterday in UTC", () => {
    // 1:30am Thursday in NZ is 12:30pm Wednesday UTC.
    expect(labels(new Date("2026-12-02T12:30:00Z"))[0]).toBe("Tomorrow 7am: Fri 4 Dec, 7:00am");
  });

  it("crosses a month and a year end", () => {
    expect(labels(nz("2026-11-30", "09:00"))[0]).toBe("Tomorrow 7am: Tue 1 Dec, 7:00am");
    const newYear = quickPicks(nz("2026-12-31", "09:00"))[0].at;
    expect(formatReminderTime(newYear, nz("2026-12-31", "09:00"))).toBe("Fri 1 Jan 2027, 7:00am");
  });

  it("uses NZDT once daylight saving has started overnight", () => {
    const tomorrow = quickPicks(nz("2026-09-26", "10:00"))[0].at;
    expect(tomorrow.toISOString()).toBe("2026-09-26T18:00:00.000Z"); // 7am NZDT on 27 Sep
  });
});

describe("overdue and due today", () => {
  const now = nz("2026-12-04", "10:00");

  it("is overdue once the reminder has passed and the item is still Fail or In progress", () => {
    const due = nz("2026-12-04", "09:59").toISOString();
    expect(isOverdue({ status: "fail", reminder_due_at: due }, now)).toBe(true);
    expect(isOverdue({ status: "in_progress", reminder_due_at: due }, now)).toBe(true);
    expect(isOverdue({ status: "pass", reminder_due_at: due }, now)).toBe(false);
    expect(isOverdue({ status: "not_started", reminder_due_at: due }, now)).toBe(false);
    expect(isOverdue({ status: "fail", reminder_due_at: null }, now)).toBe(false);
    // Exactly on time counts as overdue.
    expect(isOverdue({ status: "fail", reminder_due_at: now.toISOString() }, now)).toBe(true);
  });

  it("is due today when the reminder is later today in NZ and the item isn't done", () => {
    const tonight = nz("2026-12-04", "23:59").toISOString();
    expect(isDueToday({ status: "fail", reminder_due_at: tonight }, now)).toBe(true);
    expect(isDueToday({ status: "not_started", reminder_due_at: tonight }, now)).toBe(true);
    expect(isDueToday({ status: "na", reminder_due_at: tonight }, now)).toBe(false);
    expect(isDueToday({ status: "fail", reminder_due_at: nz("2026-12-05", "00:00").toISOString() }, now)).toBe(false);
    // Already passed: that's overdue, not due today.
    expect(isDueToday({ status: "fail", reminder_due_at: nz("2026-12-04", "08:00").toISOString() }, now)).toBe(false);
  });
});

describe("formatting", () => {
  it("shows reminders as weekday, date and 12-hour time", () => {
    const now = nz("2026-12-01", "09:00");
    expect(formatReminderTime(nz("2026-12-05", "07:00"), now)).toBe("Sat 5 Dec, 7:00am");
    expect(formatReminderTime(nz("2026-12-05", "12:30"), now)).toBe("Sat 5 Dec, 12:30pm");
    expect(formatReminderTime(nz("2026-12-05", "00:15"), now)).toBe("Sat 5 Dec, 12:15am");
    expect(formatShortDateTime(nz("2026-12-05", "08:00"))).toBe("5 Dec 8:00am");
  });
});
