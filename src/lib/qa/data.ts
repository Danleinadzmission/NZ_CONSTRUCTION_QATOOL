import "server-only";
import { cache } from "react";
import { getProjectAccess } from "../data";
import { tradeLabel } from "../format";
import { one } from "../rows";
import { createClient } from "../supabase/server";
import type { ItemReminder, ProjectRole, QaItem, QaSection, QaStatus, SheetPhoto } from "../types";
import type { QaRole } from "./status";

// Every loader runs as the logged-in person, so RLS decides what comes back.

export const ITEM_COLUMNS =
  "id, section_id, sheet_id, title, requirement, source, is_hold_point, position, status, status_changed_at, assigned_user_id, assigned_trade_id, trade_id, reminder_due_at, first_failed_at, last_failed_at";

export const PHOTO_COLUMNS =
  "id, item_id, sheet_id, comment_id, project_trade_id, taken_at, stamp_text, location_status, uploaded_by, removed_at, profiles!qa_photos_uploaded_by_fkey(full_name, email)";

// Shapes a photo row from the database into a SheetPhoto.
export function toSheetPhoto(row: Record<string, unknown>): SheetPhoto {
  const person = one(row.profiles as { full_name: string; email: string | null } | null);
  const photo = { ...row } as Omit<SheetPhoto, "uploaded_by_name"> & { profiles?: unknown };
  delete photo.profiles;
  return { ...photo, uploaded_by_name: person?.full_name || person?.email || "Someone" };
}

export const getQaRole = cache(async (projectId: string): Promise<QaRole> => {
  const access = await getProjectAccess(projectId);
  if (access.isManager) return "manager";
  if (access.isStaff) return "staff";
  const supabase = await createClient();
  const { data } = await supabase.rpc("my_project_role", { target_project_id: projectId });
  return (data as ProjectRole | null) === "subcontractor" ? "subcontractor" : "viewer";
});

export type AssigneeOption = { value: string; label: string; group: "People" | "Trades" };

// People on the project and the project's trades, for "Assigned to" pickers.
// Values are "user:<id>" or "trade:<id>".
export const getAssigneeOptions = cache(async (projectId: string) => {
  const supabase = await createClient();
  const [{ data: members }, { data: trades }] = await Promise.all([
    supabase.from("project_members").select("user_id, profiles(full_name, email)").eq("project_id", projectId),
    supabase
      .from("project_trades")
      .select("id, scope_note, trade_companies(trade, company_name)")
      .eq("project_id", projectId),
  ]);
  const people: AssigneeOption[] = (members ?? [])
    .map((m) => {
      const p = one(m.profiles);
      return { value: `user:${m.user_id}`, label: p?.full_name || p?.email || "Someone", group: "People" as const };
    })
    .sort((a, b) => a.label.localeCompare(b.label));
  const tradeOptions: AssigneeOption[] = (trades ?? [])
    .map((t) => {
      const c = one(t.trade_companies);
      return {
        value: `trade:${t.id}`,
        label: c ? tradeLabel(c.trade, c.company_name, t.scope_note) : "Trade",
        group: "Trades" as const,
      };
    })
    .sort((a, b) => a.label.localeCompare(b.label));
  return [...people, ...tradeOptions];
});

export function assigneeValue(item: { assigned_user_id: string | null; assigned_trade_id: string | null }): string {
  if (item.assigned_user_id) return `user:${item.assigned_user_id}`;
  if (item.assigned_trade_id) return `trade:${item.assigned_trade_id}`;
  return "";
}

export type SheetSummary = {
  id: string;
  name: string;
  level_zone: string | null;
  project_trade_id: string | null;
  assigned_to: string | null;
};

// A sheet with its sections and items (with comment counts).
export async function getSheet(sheetId: string) {
  const supabase = await createClient();
  const [{ data: sheet }, { data: sections }, { data: items }, { data: photos }, { data: reminders }] = await Promise.all([
    supabase
      .from("qa_sheets")
      .select(
        "id, project_id, name, level_zone, project_trade_id, assigned_to, template_id, created_by, archived_at, templates(name), archiver:profiles!qa_sheets_archived_by_fkey(full_name, email)",
      )
      .eq("id", sheetId)
      .maybeSingle(),
    supabase.from("qa_sections").select("id, title, position").eq("sheet_id", sheetId).is("removed_at", null).order("position"),
    supabase
      .from("qa_items")
      .select(`${ITEM_COLUMNS}, qa_comments(count)`)
      .eq("sheet_id", sheetId)
      .is("removed_at", null)
      .order("position"),
    supabase
      .from("qa_photos")
      .select(PHOTO_COLUMNS)
      .eq("sheet_id", sheetId)
      .eq("status", "ready")
      .is("removed_at", null)
      .order("taken_at"),
    supabase
      .from("qa_reminders")
      .select("id, item_id, due_at, send_to, channel, created_by")
      .eq("sheet_id", sheetId)
      .eq("status", "scheduled"),
  ]);
  if (!sheet) return null;

  const qaItems: QaItem[] = (items ?? []).map(({ qa_comments, ...item }) => ({
    ...item,
    comment_count: one(qa_comments as { count: number }[] | null)?.count ?? 0,
  }));
  return {
    sheet: {
      ...sheet,
      template_name: one(sheet.templates)?.name ?? null,
      archived_by_name: one(sheet.archiver)?.full_name || one(sheet.archiver)?.email || null,
    },
    sections: (sections ?? []) as QaSection[],
    items: qaItems,
    photos: (photos ?? []).map((p) => toSheetPhoto(p)),
    reminders: (reminders ?? []) as ItemReminder[],
  };
}

// Items across a project, with the sheet details the lists and filters need.
export async function getProjectItems(projectId: string) {
  const supabase = await createClient();
  const { data } = await supabase
    .from("qa_items")
    .select(`${ITEM_COLUMNS}, qa_sheets!inner(name, level_zone, project_trade_id), qa_sections(position)`)
    .eq("project_id", projectId)
    .is("removed_at", null)
    // Archived sheets are kept out of lists and totals.
    .is("qa_sheets.archived_at", null)
    .order("position");
  return (data ?? []).map(({ qa_sheets, qa_sections, ...item }) => {
    const sheet = one(qa_sheets);
    return {
      ...item,
      section_position: one(qa_sections)?.position ?? 0,
      status: item.status as QaStatus,
      sheet_name: sheet?.name ?? "",
      level_zone: (sheet?.level_zone as string | null) ?? null,
      sheet_trade_id: (sheet?.project_trade_id as string | null) ?? null,
    };
  });
}
