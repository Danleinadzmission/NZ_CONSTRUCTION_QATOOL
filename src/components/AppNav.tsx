"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ProjectSummary } from "@/lib/types";
import { currentProjectId } from "./currentProject";

type NavProps = {
  projects: ProjectSummary[];
  isCompanyMember: boolean; // false for guests (subcontractors, viewers)
  isAdmin: boolean;
};

type NavItem = { href: string; label: string; icon: string; active: boolean; disabled?: boolean };

function projectItems(pathname: string, projects: ProjectSummary[]): NavItem[] {
  const openProject = currentProjectId(pathname);
  const projectId = openProject ?? projects[0]?.id ?? null;
  return [
    {
      href: "/projects",
      label: "Projects",
      icon: "▦",
      active: pathname.startsWith("/projects") && !openProject,
    },
    {
      href: projectId ? `/projects/${projectId}` : "/projects",
      label: "Overview",
      icon: "◎",
      active: openProject !== null && !pathname.includes("/defects"),
      disabled: !projectId,
    },
  ];
}

const accountItem = (pathname: string): NavItem => ({
  href: "/account",
  label: "My profile",
  icon: "◉",
  active: pathname.startsWith("/account"),
});

function linkClass(item: NavItem, base: string, on: string, off: string) {
  return `${base} ${item.active ? on : off} ${item.disabled ? "pointer-events-none opacity-40" : ""}`;
}

const tasksItem = (pathname: string): NavItem => ({
  href: "/tasks",
  label: "My tasks",
  icon: "✓",
  active: pathname.startsWith("/tasks"),
});

// Side navigation for laptop screens.
export function SideNav({ projects, isCompanyMember, isAdmin }: NavProps) {
  const pathname = usePathname();
  const items: NavItem[] = [
    ...projectItems(pathname, projects),
    tasksItem(pathname),
    ...(isCompanyMember
      ? [{ href: "/templates", label: "Templates", icon: "☰", active: pathname.startsWith("/templates") }]
      : []),
    ...(isAdmin ? [{ href: "/people", label: "People and roles", icon: "☺", active: pathname.startsWith("/people") }] : []),
    ...(isCompanyMember
      ? [{ href: "/trades", label: "Trade directory", icon: "⚒", active: pathname.startsWith("/trades") }]
      : []),
    accountItem(pathname),
  ];

  return (
    <nav className="space-y-1">
      {items.map((item) => (
        <Link
          key={item.label}
          href={item.href}
          aria-current={item.active ? "page" : undefined}
          aria-disabled={item.disabled}
          className={linkClass(
            item,
            "flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium",
            "bg-teal-50 text-teal-800",
            "text-slate-700 hover:bg-slate-100",
          )}
        >
          <span aria-hidden className="w-4 text-center">{item.icon}</span>
          {item.label}
        </Link>
      ))}
    </nav>
  );
}

// Bottom navigation for phones and tablets. Company pages sit under one "Company" tab.
// Guests (subcontractors) get Defects instead, so their list is one tap away.
export function BottomNav({ projects, isCompanyMember }: NavProps) {
  const pathname = usePathname();
  const projectId = currentProjectId(pathname) ?? projects[0]?.id ?? null;
  const items: NavItem[] = [
    ...projectItems(pathname, projects),
    tasksItem(pathname),
    ...(!isCompanyMember && projectId
      ? [{ href: `/projects/${projectId}/defects`, label: "Defects", icon: "⚑", active: pathname.includes("/defects") }]
      : []),
    ...(isCompanyMember
      ? [
          {
            href: "/company",
            label: "Company",
            icon: "⌂",
            active: ["/company", "/people", "/trades", "/templates"].some((p) => pathname.startsWith(p)),
          },
        ]
      : []),
    accountItem(pathname),
  ];

  return (
    <nav className="fixed inset-x-0 bottom-0 z-20 border-t border-slate-200 bg-white pb-[env(safe-area-inset-bottom)] lg:hidden">
      <ul className={`grid ${items.length === 5 ? "grid-cols-5" : "grid-cols-4"}`}>
        {items.map((item) => (
          <li key={item.label}>
            <Link
              href={item.href}
              aria-current={item.active ? "page" : undefined}
              aria-disabled={item.disabled}
              className={linkClass(
                item,
                "flex flex-col items-center gap-0.5 py-2.5 text-xs font-medium",
                "text-teal-700",
                "text-slate-500",
              )}
            >
              <span aria-hidden className="text-lg leading-none">{item.icon}</span>
              {item.label}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
