"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ProjectSummary } from "@/lib/types";
import { currentProjectId } from "./currentProject";

type NavItem = { href: string; label: string; icon: string; active: boolean; disabled?: boolean };

function useNavItems(projects: ProjectSummary[]): NavItem[] {
  const pathname = usePathname();
  const projectId = currentProjectId(pathname) ?? projects[0]?.id ?? null;
  const inProject = currentProjectId(pathname) !== null;

  return [
    {
      href: "/projects",
      label: "Projects",
      icon: "▦",
      active: pathname.startsWith("/projects") && !inProject,
    },
    {
      href: projectId ? `/projects/${projectId}` : "/projects",
      label: "Overview",
      icon: "◎",
      active: inProject,
      disabled: !projectId,
    },
    {
      href: "/account",
      label: "Account",
      icon: "◉",
      active: pathname.startsWith("/account"),
    },
  ];
}

// Side navigation for laptop screens.
export function SideNav({ projects }: { projects: ProjectSummary[] }) {
  const items = useNavItems(projects);
  return (
    <nav className="space-y-1">
      {items.map((item) => (
        <Link
          key={item.label}
          href={item.href}
          aria-current={item.active ? "page" : undefined}
          aria-disabled={item.disabled}
          className={`flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium ${
            item.active ? "bg-teal-50 text-teal-800" : "text-slate-700 hover:bg-slate-100"
          } ${item.disabled ? "pointer-events-none opacity-40" : ""}`}
        >
          <span aria-hidden className="w-4 text-center">{item.icon}</span>
          {item.label}
        </Link>
      ))}
    </nav>
  );
}

// Bottom navigation for phones and tablets.
export function BottomNav({ projects }: { projects: ProjectSummary[] }) {
  const items = useNavItems(projects);
  return (
    <nav className="fixed inset-x-0 bottom-0 z-20 border-t border-slate-200 bg-white pb-[env(safe-area-inset-bottom)] lg:hidden">
      <ul className="grid grid-cols-3">
        {items.map((item) => (
          <li key={item.label}>
            <Link
              href={item.href}
              aria-current={item.active ? "page" : undefined}
              aria-disabled={item.disabled}
              className={`flex flex-col items-center gap-0.5 py-2.5 text-xs font-medium ${
                item.active ? "text-teal-700" : "text-slate-500"
              } ${item.disabled ? "pointer-events-none opacity-40" : ""}`}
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
