import { formatNzDate, formatNzTime } from "../format";

// The evidence stamp burned onto every photo. Used by the browser (to draw it)
// and the server (to save the same text on the photo record), so they match.

export type PhotoLocation =
  | { status: "ok"; latitude: number; longitude: number; accuracy: number | null }
  | { status: "denied" | "unavailable" };

export type StampDetails = {
  takenAt: Date;
  location: PhotoLocation;
  projectName: string;
  personName: string;
};

const zoneFormatter = new Intl.DateTimeFormat("en-NZ", { timeZone: "Pacific/Auckland", timeZoneName: "short" });

// "NZDT" in summer, "NZST" in winter.
export function nzZone(date: Date): string {
  return zoneFormatter.formatToParts(date).find((p) => p.type === "timeZoneName")?.value ?? "NZT";
}

// "-36.84850, 174.76330 (±12m)" or "Location unavailable"
export function locationText(location: PhotoLocation): string {
  if (location.status !== "ok") return "Location unavailable";
  const accuracy = location.accuracy !== null ? ` (±${Math.round(location.accuracy)}m)` : "";
  return `${location.latitude.toFixed(5)}, ${location.longitude.toFixed(5)}${accuracy}`;
}

// Two lines: when and where, then which project and who.
//   "4 Dec 2026, 8:05am NZDT · -36.84850, 174.76330 (±12m)"
//   "Ponsonby Office Fit-out · Mike Manager"
export function stampLines(details: StampDetails): [string, string] {
  const when = `${formatNzDate(details.takenAt)}, ${formatNzTime(details.takenAt)} ${nzZone(details.takenAt)}`;
  return [`${when} · ${locationText(details.location)}`, `${details.projectName} · ${details.personName}`];
}

export function stampText(details: StampDetails): string {
  return stampLines(details).join("\n");
}

// The photo's own time if we have it and it's believable, otherwise the upload time.
// "Believable" = not in the future (allowing 5 minutes for clock drift).
export function resolveTakenAt(
  exifTime: Date | null,
  uploadTime: Date,
): { takenAt: Date; source: "exif" | "upload" } {
  if (exifTime && !Number.isNaN(exifTime.getTime()) && exifTime.getTime() <= uploadTime.getTime() + 5 * 60 * 1000) {
    return { takenAt: exifTime, source: "exif" };
  }
  return { takenAt: uploadTime, source: "upload" };
}

// Orders trade buttons: most photos on this project first, then by name.
export function mostUsedTrades<T extends { value: string; label: string }>(trades: T[], counts: Record<string, number>): T[] {
  return [...trades].sort((a, b) => (counts[b.value] ?? 0) - (counts[a.value] ?? 0) || a.label.localeCompare(b.label));
}
