import "server-only";
import { redirect } from "next/navigation";
import { cache } from "react";
import { createClient } from "./supabase/server";
import type { CompanyRole, ProjectSummary } from "./types";

export type CurrentUser = {
  id: string;
  email: string;
  fullName: string;
};

export type Membership = {
  companyId: string;
  companyName: string;
  role: CompanyRole;
};

// The logged-in user. Sends logged-out visitors to /login.
// `cache` means this runs once per request, however many components call it.
export const getCurrentUser = cache(async (): Promise<CurrentUser> => {
  const supabase = await createClient();
  const { data, error } = await supabase.auth.getUser();
  if (error || !data.user) redirect("/login");

  const { data: profile } = await supabase
    .from("profiles")
    .select("full_name")
    .eq("id", data.user.id)
    .single();

  return {
    id: data.user.id,
    email: data.user.email ?? "",
    fullName: profile?.full_name ?? "",
  };
});

// Projects the user can see. RLS does the filtering.
export const getMyProjects = cache(async (): Promise<ProjectSummary[]> => {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("projects")
    .select("id, name, site_address, status")
    .order("name");
  if (error) throw new Error(`Could not load projects: ${error.message}`);
  return data;
});

// Companies the user belongs to, with their role in each.
export const getMyMemberships = cache(async (): Promise<Membership[]> => {
  const user = await getCurrentUser();
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("company_members")
    .select("company_id, role, companies(name)")
    .eq("user_id", user.id);
  if (error) throw new Error(`Could not load companies: ${error.message}`);

  return data.map((row) => {
    // Supabase can't tell, without generated types, that each member row has one
    // company, so it types `companies` as a list. Handle both shapes.
    const company = Array.isArray(row.companies) ? row.companies[0] : row.companies;
    return {
      companyId: row.company_id,
      companyName: company?.name ?? "",
      role: row.role,
    };
  });
});

// Companies where the user is an admin (and so can create projects).
export async function getAdminCompanies(): Promise<Membership[]> {
  const memberships = await getMyMemberships();
  return memberships.filter((m) => m.role === "admin");
}
