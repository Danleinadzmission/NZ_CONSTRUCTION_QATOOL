// Plain types for the rows we read from the database.
// Keep these in step with supabase/migrations.

export type CompanyRole = "admin" | "moderator" | "member";

export type ProjectRole =
  | "construction_manager"
  | "site_manager"
  | "hs_manager"
  | "subcontractor"
  | "viewer";

export type ProjectStatus = "active" | "completed";

export type Project = {
  id: string;
  company_id: string;
  name: string;
  site_address: string | null;
  client: string | null;
  consent_number: string | null;
  council: string | null;
  start_date: string | null;
  target_completion: string | null;
  status: ProjectStatus;
};

// The short version used in lists and the project switcher.
export type ProjectSummary = Pick<Project, "id" | "name" | "site_address" | "status">;

// What a form's server action sends back to the page.
export type FormState = {
  error?: string;
  message?: string;
};
