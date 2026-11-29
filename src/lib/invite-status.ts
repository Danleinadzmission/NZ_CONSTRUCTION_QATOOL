import type { InviteStatus } from "./types";

export type InviteDisplayStatus = "invited" | "expired" | "accepted" | "cancelled";

// What to show for an invite. A pending invite past its expiry shows as expired.
export function inviteDisplayStatus(
  invite: { status: InviteStatus; expires_at: string },
  now: Date = new Date(),
): InviteDisplayStatus {
  if (invite.status === "accepted") return "accepted";
  if (invite.status === "cancelled") return "cancelled";
  return new Date(invite.expires_at) < now ? "expired" : "invited";
}

export const INVITE_STATUS_LABELS: Record<InviteDisplayStatus, string> = {
  invited: "Invited",
  expired: "Expired",
  accepted: "Accepted",
  cancelled: "Cancelled",
};

// Trims and lower-cases an email address. Returns "" if it doesn't look like one.
export function normaliseEmail(value: string): string {
  const email = value.trim().toLowerCase();
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? email : "";
}
