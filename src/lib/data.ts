import "server-only";
import { redirect } from "next/navigation";
import { cache } from "react";
import { one } from "./rows";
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
    const company = one(row.companies);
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

export type ProjectAccess = {
  isManager: boolean; // company admin or construction manager: can manage team and trades
  isStaff: boolean; // also site and H&S managers: can see the whole team and trade list
};

// What the current user can do on a project. Uses the same database functions as RLS.
export const getProjectAccess = cache(async (projectId: string): Promise<ProjectAccess> => {
  const supabase = await createClient();
  const [manager, staff] = await Promise.all([
    supabase.rpc("is_project_manager", { target_project_id: projectId }),
    supabase.rpc("is_project_staff", { target_project_id: projectId }),
  ]);
  return { isManager: manager.data === true, isStaff: staff.data === true };
});

// The project (if this person can see it) with its company name.
export const getProject = cache(async (projectId: string) => {
  const supabase = await createClient();
  const { data } = await supabase
    .from("projects")
    .select(
      "id, company_id, name, site_address, client, consent_number, council, start_date, target_completion, status",
    )
    .eq("id", projectId)
    .maybeSingle();
  return data;
});
