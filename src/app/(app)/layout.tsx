import Link from "next/link";
import { BottomNav, SideNav } from "@/components/AppNav";
import { LogOutButton } from "@/components/LogOutButton";
import { NotificationBell } from "@/components/NotificationBell";
import { ProjectSwitcher } from "@/components/ProjectSwitcher";
import { getCurrentUser, getMyMemberships, getMyProjects } from "@/lib/data";
import { getUnreadCount } from "@/lib/notifications";

// The app shell: side navigation on laptop, top bar and bottom navigation on phone and tablet.
export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const user = await getCurrentUser(); // also redirects logged-out visitors to /login
  const [projects, memberships, unread] = await Promise.all([getMyProjects(), getMyMemberships(), getUnreadCount()]);
  const nav = {
    projects,
    isCompanyMember: memberships.length > 0,
    isAdmin: memberships.some((m) => m.role === "admin"),
  };

  return (
    <div className="min-h-dvh lg:flex">
      <aside className="hidden lg:sticky lg:top-0 lg:flex lg:h-dvh lg:w-64 lg:flex-col lg:gap-6 lg:border-r lg:border-slate-200 lg:bg-white lg:p-4">
        <div className="flex items-center justify-between gap-2">
          <Link href="/projects" className="text-xl font-bold text-teal-800">
            Site QA
          </Link>
          <NotificationBell key={unread} initialCount={unread} />
        </div>
        <ProjectSwitcher projects={projects} />
        <SideNav {...nav} />
        <div className="mt-auto space-y-3 border-t border-slate-200 pt-4">
          <div className="text-sm">
            <p className="font-medium text-slate-900">{user.fullName || user.email}</p>
            <p className="truncate text-slate-500">{user.email}</p>
          </div>
          <LogOutButton className="w-full" />
        </div>
      </aside>

      <div className="flex-1">
        <header className="sticky top-0 z-10 flex items-center gap-3 border-b border-slate-200 bg-white px-4 py-3 lg:hidden">
          <Link href="/projects" className="shrink-0 text-lg font-bold text-teal-800">
            Site QA
          </Link>
          <div className="min-w-0 flex-1">
            <ProjectSwitcher projects={projects} />
          </div>
          <NotificationBell key={unread} initialCount={unread} />
        </header>

        <main className="mx-auto w-full max-w-5xl px-4 pb-24 pt-6 sm:px-6 lg:px-8 lg:pb-10">{children}</main>
      </div>

      <BottomNav {...nav} />
    </div>
  );
}
