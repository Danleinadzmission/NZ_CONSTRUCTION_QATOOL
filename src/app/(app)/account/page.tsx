import { LogOutButton } from "@/components/LogOutButton";
import { getCurrentUser, getMyMemberships } from "@/lib/data";
import { COMPANY_ROLE_LABELS } from "@/lib/format";
import { type Preference, withDefaults } from "@/lib/notification-prefs";
import { createClient } from "@/lib/supabase/server";
import { NotificationSettings } from "./NotificationSettings";

export const metadata = { title: "My profile" };

export default async function AccountPage() {
  const supabase = await createClient();
  const [user, memberships, { data: prefs }] = await Promise.all([
    getCurrentUser(),
    getMyMemberships(),
    supabase.from("notification_preferences").select("kind, email, in_app"),
  ]);

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <h1 className="text-2xl font-semibold">My profile</h1>

      <section className="rounded-2xl bg-white p-5 shadow-sm ring-1 ring-slate-200">
        <p className="font-medium">{user.fullName || "No name set"}</p>
        <p className="text-sm text-slate-600">{user.email}</p>
      </section>

      <section className="rounded-2xl bg-white p-5 shadow-sm ring-1 ring-slate-200" aria-labelledby="notifications-heading">
        <h2 id="notifications-heading" className="font-semibold">Notifications</h2>
        <p className="mb-2 text-sm text-slate-600">Choose how you hear about your items. Text messages are coming soon.</p>
        <NotificationSettings initial={withDefaults((prefs ?? []) as Preference[])} />
      </section>

      <section className="rounded-2xl bg-white p-5 shadow-sm ring-1 ring-slate-200">
        <h2 className="mb-3 font-semibold">Companies</h2>
        {memberships.length === 0 ? (
          <p className="text-sm text-slate-600">You&apos;re a guest on projects only.</p>
        ) : (
          <ul className="space-y-2">
            {memberships.map((m) => (
              <li key={m.companyId} className="flex justify-between gap-4 text-sm">
                <span>{m.companyName}</span>
                <span className="text-slate-500">{COMPANY_ROLE_LABELS[m.role]}</span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <LogOutButton />
    </div>
  );
}
