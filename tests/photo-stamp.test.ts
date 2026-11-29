import { describe, expect, it } from "vitest";
import { isRetryable, retryDelay } from "@/lib/photos/retry";
import { locationText, mostUsedTrades, resolveTakenAt, stampLines } from "@/lib/photos/stamp";

const at = (iso: string) => new Date(iso);

describe("photo stamp", () => {
  it("shows NZ date and 12-hour time, with daylight saving", () => {
    const [line1, line2] = stampLines({
      takenAt: at("2026-12-03T19:05:00Z"),
      location: { status: "ok", latitude: -36.848461, longitude: 174.763336, accuracy: 12.4 },
      projectName: "Ponsonby Office Fit-out",
      personName: "Mike Manager",
    });
    expect(line1).toBe("4 Dec 2026, 8:05am NZDT · -36.84846, 174.76334 (±12m)");
    expect(line2).toBe("Ponsonby Office Fit-out · Mike Manager");
  });

  it("uses NZST in winter and pm times", () => {
    const [line1] = stampLines({
      takenAt: at("2026-06-15T03:30:00Z"),
      location: { status: "unavailable" },
      projectName: "P",
      personName: "Q",
    });
    expect(line1).toBe("15 Jun 2026, 3:30pm NZST · Location unavailable");
  });

  it("says Location unavailable when permission is denied, and leaves out unknown accuracy", () => {
    expect(locationText({ status: "denied" })).toBe("Location unavailable");
    expect(locationText({ status: "ok", latitude: -43.5, longitude: 172.6, accuracy: null })).toBe("-43.50000, 172.60000");
  });

  it("uses the photo's own time, or the upload time if it's missing or in the future", () => {
    const upload = at("2026-12-04T00:00:00Z");
    expect(resolveTakenAt(at("2026-12-03T22:00:00Z"), upload)).toEqual({ takenAt: at("2026-12-03T22:00:00Z"), source: "exif" });
    expect(resolveTakenAt(null, upload)).toEqual({ takenAt: upload, source: "upload" });
    expect(resolveTakenAt(at("2026-12-05T00:00:00Z"), upload)).toEqual({ takenAt: upload, source: "upload" });
    expect(resolveTakenAt(new Date("nonsense"), upload).source).toBe("upload");
  });
});

describe("trade buttons", () => {
  it("puts the most used trades first, then alphabetical", () => {
    const trades = [
      { value: "a", label: "Electrician – Volt" },
      { value: "b", label: "Concrete – Ready Mix" },
      { value: "c", label: "Reo / Steelfix – Ironclad" },
    ];
    expect(mostUsedTrades(trades, { c: 5, a: 2 }).map((t) => t.value)).toEqual(["c", "a", "b"]);
    expect(mostUsedTrades(trades, {}).map((t) => t.value)).toEqual(["b", "a", "c"]);
  });
});

describe("upload retries", () => {
  it("waits longer each time, then stops for Tap to retry", () => {
    expect([1, 2, 3, 4].map(retryDelay)).toEqual([2000, 5000, 15000, null]);
  });

  it("retries network and server errors, not refusals", () => {
    expect(isRetryable(0)).toBe(true);
    expect(isRetryable(503)).toBe(true);
    expect(isRetryable(408)).toBe(true);
    expect(isRetryable(403)).toBe(false);
    expect(isRetryable(400)).toBe(false);
  });
});
