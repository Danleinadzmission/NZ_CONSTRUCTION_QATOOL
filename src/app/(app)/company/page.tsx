import Link from "next/link";
import { getMyMemberships } from "@/lib/data";

export const metadata = { title: "Company" };

// Phone hub for company pages (on laptop these are in the sidebar).
export default async function CompanyPage() {
  const memberships = await getMyMemberships();
  const isAdmin = memberships.some((m) => m.role === "admin");
  const links = [
    ...(isAdmin ? [{ href: "/people", title: "People and roles", text: "Invite people, change roles and authoring rights" }] : []),
    { href: "/templates", title: "Template library", text: "QA templates used to build sheets on every project" },
    { href: "/trades", title: "Trade directory", text: "Subcontractors your company works with" },
  ];

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-semibold">{memberships[0]?.companyName ?? "Company"}</h1>
      {memberships.length === 0 ? (
        <p className="text-slate-600">You&apos;re a guest on projects only.</p>
      ) : (
        <ul className="space-y-3">
          {links.map((link) => (
            <li key={link.href}>
              <Link href={link.href} className="block rounded-2xl bg-white p-5 shadow-sm ring-1 ring-slate-200 hover:ring-teal-600">
                <p className="font-semibold">{link.title}</p>
                <p className="text-sm text-slate-600">{link.text}</p>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
