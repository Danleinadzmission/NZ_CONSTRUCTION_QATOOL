import { ActionButton } from "@/components/actions";
import { formatNzDateTime } from "@/lib/format";
import { getNotifications } from "@/lib/notifications";
import { markAllRead } from "./actions";

export const metadata = { title: "Notifications" };

const KIND_ICONS: Record<string, string> = {
  assigned: "👤",
  trade_fail: "✕",
  comment: "💬",
  reminder: "⏰",
  daily_summary: "☀",
};

// Newest first. Unread ones are highlighted; opening one marks it read.
export default async function NotificationsPage() {
  const notifications = await getNotifications();
  const unread = notifications.filter((n) => !n.read_at).length;

  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold">Notifications</h1>
          <p className="text-sm text-slate-600">{unread === 0 ? "You're all caught up." : `${unread} unread`}</p>
        </div>
        {unread > 0 && <ActionButton action={markAllRead} label="Mark all read" pendingLabel="Marking…" />}
      </div>

      {notifications.length === 0 ? (
        <p className="rounded-2xl bg-white p-5 text-sm text-slate-600 shadow-sm ring-1 ring-slate-200">
          Nothing yet. You&apos;ll be told here when you&apos;re assigned an item, a trade of yours fails one, someone
          comments on your item, or a reminder is due.
        </p>
      ) : (
        <ul className="divide-y divide-slate-100 overflow-hidden rounded-2xl bg-white shadow-sm ring-1 ring-slate-200">
          {notifications.map((n) => (
            <li key={n.id}>
              <a
                href={`/notifications/${n.id}`}
                className={`flex gap-3 px-4 py-3 hover:bg-slate-50 ${n.read_at ? "" : "bg-teal-50/70"}`}
              >
                <span aria-hidden className="mt-0.5 w-5 shrink-0 text-center">{KIND_ICONS[n.kind] ?? "•"}</span>
                <span className="min-w-0 flex-1">
                  <span className={`block ${n.read_at ? "text-slate-800" : "font-semibold text-slate-900"}`}>
                    {!n.read_at && <span className="sr-only">Unread: </span>}
                    {n.title}
                  </span>
                  {n.body && <span className="block truncate text-sm text-slate-600">{n.body}</span>}
                  <span className="block text-xs text-slate-500">{formatNzDateTime(n.created_at)}</span>
                </span>
                {!n.read_at && <span aria-hidden className="mt-2 h-2.5 w-2.5 shrink-0 rounded-full bg-teal-600" />}
              </a>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
