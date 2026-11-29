import type { NotificationKind } from "./email/notifications";

// The notification types people can turn on and off in My profile. The defaults
// here match the database (notification_wanted in the stage 5 migration).
// null means that channel isn't offered for the type.

export type NotificationType = {
  kind: NotificationKind;
  label: string;
  description: string;
  email: boolean | null; // default
  inApp: boolean | null; // default
};

export const NOTIFICATION_TYPES: NotificationType[] = [
  { kind: "assigned", label: "Assigned to me", description: "An item is assigned to you or your trade.", email: true, inApp: true },
  { kind: "trade_fail", label: "My trade's fails", description: "An item for your trade is marked Fail.", email: true, inApp: true },
  { kind: "comment", label: "Comments", description: "Someone comments on an item assigned to you.", email: null, inApp: true },
  { kind: "reminder", label: "Reminders", description: "A reminder on an item is due.", email: true, inApp: true },
];

export const DAILY_SUMMARY: NotificationType = {
  kind: "daily_summary",
  label: "Daily summary",
  description: "7:00am, listing your overdue and due-today items. Only sent if there's something to report.",
  email: false,
  inApp: null,
};

export type Preference = { kind: NotificationKind; email: boolean; in_app: boolean };

// The person's saved choices over the defaults.
export function withDefaults(saved: Preference[]): Record<NotificationKind, { email: boolean; inApp: boolean }> {
  const result = {} as Record<NotificationKind, { email: boolean; inApp: boolean }>;
  for (const type of [...NOTIFICATION_TYPES, DAILY_SUMMARY]) {
    const row = saved.find((p) => p.kind === type.kind);
    result[type.kind] = {
      email: type.email === null ? false : (row?.email ?? type.email),
      inApp: type.inApp === null ? false : (row?.in_app ?? type.inApp),
    };
  }
  return result;
}
