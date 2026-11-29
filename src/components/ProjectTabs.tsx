"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

export function ProjectTabs({ projectId }: { projectId: string }) {
  const pathname = usePathname();
  const base = `/projects/${projectId}`;
  const tabs = [
    { href: base, label: "Overview" },
    { href: `${base}/sheets`, label: "QA sheets" },
    { href: `${base}/items`, label: "Open items" },
    { href: `${base}/defects`, label: "Defects" },
    { href: `${base}/photos`, label: "Photos" },
    { href: `${base}/team`, label: "Team" },
    { href: `${base}/trades`, label: "Trades" },
  ];
  return (
    <nav className="-mx-4 overflow-x-auto border-b border-slate-200 px-4 sm:mx-0 sm:px-0">
      <ul className="flex gap-1 whitespace-nowrap">
        {tabs.map((tab) => {
          const active = tab.href === base ? pathname === base : pathname.startsWith(tab.href);
          return (
            <li key={tab.href}>
              <Link
                href={tab.href}
                aria-current={active ? "page" : undefined}
                className={`block border-b-2 px-4 py-3 text-sm font-medium ${
                  active ? "border-teal-700 text-teal-800" : "border-transparent text-slate-600 hover:text-slate-900"
                }`}
              >
                {tab.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
