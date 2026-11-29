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
  // Errors shown under each field, and what was typed (so it isn't lost).
  fieldErrors?: Record<string, string>;
  values?: Record<string, string>;
};

export type AppAccess = "email_only" | "app";

export type InviteStatus = "pending" | "accepted" | "cancelled";

// A subcontractor company in the company trade directory.
export type TradeCompany = {
  id: string;
  trade: string;
  company_name: string;
  contact_name: string | null;
  email: string | null;
  mobile: string | null;
  extra_emails: string[];
  notes: string | null;
  archived_at: string | null;
};

// One company on a project's trade list.
export type ProjectTrade = {
  id: string;
  scope_note: string | null;
  app_access: AppAccess;
  trade_company: TradeCompany;
};

export type Invite = {
  id: string;
  email: string;
  status: InviteStatus;
  expires_at: string;
  company_role: CompanyRole | null;
  can_author: boolean;
  project_role: ProjectRole | null;
  project_trade_id: string | null;
};

export type QaStatus = "not_started" | "in_progress" | "pass" | "fail" | "na";

export type ReminderChannel = "email" | "text";

export type ReminderSendTo = "me" | "assignee" | "both";

// The reminder waiting to go on an item.
export type ItemReminder = {
  id: string;
  item_id: string;
  due_at: string;
  send_to: ReminderSendTo;
  channel: ReminderChannel;
  created_by: string | null;
};

export type TemplateStatus = "draft" | "submitted" | "approved" | "rejected";

// A check item as the sheet page uses it.
export type QaItem = {
  id: string;
  section_id: string;
  sheet_id: string;
  title: string;
  requirement: string | null;
  source: string | null;
  is_hold_point: boolean;
  position: number;
  status: QaStatus;
  status_changed_at: string | null;
  assigned_user_id: string | null;
  assigned_trade_id: string | null;
  trade_id: string | null; // the item's own trade
  reminder_due_at: string | null; // the latest reminder's time, for Overdue and Due today
  first_failed_at: string | null;
  last_failed_at: string | null;
  comment_count: number;
};

export type QaSection = {
  id: string;
  title: string;
  position: number;
};

// A saved photo, as the sheet page and gallery use it.
export type SheetPhoto = {
  id: string;
  item_id: string;
  sheet_id: string;
  comment_id: string | null;
  project_trade_id: string | null;
  taken_at: string;
  stamp_text: string;
  location_status: "ok" | "denied" | "unavailable";
  uploaded_by: string;
  uploaded_by_name: string;
  removed_at: string | null;
};
