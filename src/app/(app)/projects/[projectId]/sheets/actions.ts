"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { sendEmailsSoon } from "@/lib/jobs/soon";
import { one } from "@/lib/rows";
import { createClient } from "@/lib/supabase/server";
import { validateNewSheet } from "@/lib/qa/sheet-filters";
import type { FormState, QaStatus, ReminderChannel, ReminderSendTo } from "@/lib/types";

const STATUSES: QaStatus[] = ["not_started", "in_progress", "pass", "fail", "na"];

// Refresh every page that shows this project's QA numbers.
function refresh(projectId: string) {
  revalidatePath(`/projects/${projectId}`, "layout");
  revalidatePath("/tasks");
}

// Our own database rules (P0001) come with a plain message already.
function failure(error: { code?: string; message: string }, fallback: string): FormState {
  if (error.code === "P0001") return { error: error.message };
  if (error.code === "42501") return { error: fallback };
  return { error: error.message };
}

function text(formData: FormData, key: string): string | null {
  const value = formData.get(key);
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

// Updates one item as the logged-in person. RLS and the guard trigger decide what's allowed.
async function updateItem(projectId: string, itemId: string, changes: Record<string, unknown>, fallback: string) {
  const supabase = await createClient();
  const { data, error } = await supabase.from("qa_items").update(changes).eq("id", itemId).select("id");
  if (error) return failure(error, fallback);
  if (!data?.length) return { error: fallback };
  refresh(projectId);
  sendEmailsSoon();
  return { message: "Saved." };
}

// --- Creating a sheet --------------------------------------------------------

export async function createSheet(projectId: string, _prev: FormState, formData: FormData): Promise<FormState> {
  const name = text(formData, "name");
  const levelZone = text(formData, "level_zone");
  const tradeId = text(formData, "project_trade_id");
  const assigned = text(formData, "assigned_to");
  const fieldErrors = validateNewSheet({ name, level_zone: levelZone, project_trade_id: tradeId });
  if (fieldErrors) {
    return {
      error: "Fill in the fields marked below.",
      fieldErrors,
      values: {
        template_id: text(formData, "template_id") ?? "",
        name: name ?? "",
        level_zone: levelZone ?? "",
        project_trade_id: tradeId ?? "",
        assigned_to: assigned ?? "",
      },
    };
  }

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("create_sheet", {
    target_project_id: projectId,
    source_template_id: text(formData, "template_id"),
    sheet_name: name,
    sheet_level_zone: levelZone,
    sheet_trade_id: tradeId,
    sheet_assigned_to: assigned,
  });
  if (error) return failure(error, "Only admins and construction managers can create sheets.");
  refresh(projectId);
  redirect(`/projects/${projectId}/sheets/${data}`);
}

// --- Deleting, archiving and restoring a sheet --------------------------------
// Only the sheet's creator or a company admin (checked by the database functions).

export async function deleteSheet(projectId: string, sheetId: string): Promise<FormState> {
  const supabase = await createClient();
  const { error } = await supabase.rpc("delete_qa_sheet", { target_sheet_id: sheetId });
  if (error) return failure(error, "You can't delete this sheet.");
  refresh(projectId);
  return { message: "Sheet deleted." };
}

export async function archiveSheet(projectId: string, sheetId: string): Promise<FormState> {
  const supabase = await createClient();
  const { error } = await supabase.rpc("archive_qa_sheet", { target_sheet_id: sheetId });
  if (error) return failure(error, "You can't archive this sheet.");
  refresh(projectId);
  return { message: "Sheet archived. Find it under Archived." };
}

export async function restoreSheet(projectId: string, sheetId: string): Promise<FormState> {
  const supabase = await createClient();
  const { error } = await supabase.rpc("restore_qa_sheet", { target_sheet_id: sheetId });
  if (error) return failure(error, "You can't restore this sheet.");
  refresh(projectId);
  return { message: "Sheet restored." };
}

// Remembers the "My sheets" switch on the person's profile.
export async function saveMySheetsChoice(on: boolean): Promise<void> {
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  if (auth.user) await supabase.from("profiles").update({ qa_sheets_mine_only: on }).eq("id", auth.user.id);
}

// --- Working through items ---------------------------------------------------

export async function setItemStatus(projectId: string, itemId: string, status: QaStatus): Promise<FormState> {
  if (!STATUSES.includes(status)) return { error: "Unknown status." };
  return updateItem(projectId, itemId, { status }, "You can't change this item's status.");
}

// value is "user:<id>", "trade:<id>" or "" (no one).
export async function assignItem(projectId: string, itemId: string, value: string): Promise<FormState> {
  const [kind, id] = value.split(":");
  return updateItem(
    projectId,
    itemId,
    {
      assigned_user_id: kind === "user" ? id : null,
      assigned_trade_id: kind === "trade" ? id : null,
    },
    "Only managers and site staff can assign items.",
  );
}

const SEND_TO: ReminderSendTo[] = ["me", "assignee", "both"];

// dueAt is a moment (ISO string), already worked out from NZ time in the browser.
export async function setReminder(
  projectId: string,
  itemId: string,
  dueAt: string,
  sendTo: ReminderSendTo,
  channel: ReminderChannel,
): Promise<FormState> {
  const due = new Date(dueAt);
  if (Number.isNaN(due.getTime())) return { error: "Choose a date and time." };
  if (!SEND_TO.includes(sendTo)) return { error: "Choose who gets the reminder." };
  const supabase = await createClient();
  const { error } = await supabase.rpc("set_item_reminder", {
    target_item_id: itemId,
    reminder_due_at: due.toISOString(),
    reminder_send_to: sendTo,
    reminder_channel: channel,
  });
  if (error) return failure(error, "Only managers and site staff can set reminders.");
  refresh(projectId);
  return { message: "Reminder set." };
}

export async function cancelReminder(projectId: string, itemId: string): Promise<FormState> {
  const supabase = await createClient();
  const { error } = await supabase.rpc("cancel_item_reminder", { target_item_id: itemId });
  if (error) return failure(error, "Only managers and site staff can cancel reminders.");
  refresh(projectId);
  return { message: "Reminder cancelled." };
}

// Returns the new comment's id so photos can be attached to it.
export async function addComment(
  projectId: string,
  itemId: string,
  body: string,
): Promise<FormState & { commentId?: string }> {
  if (!body.trim()) return { error: "Write a comment first." };
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  const { data, error } = await supabase
    .from("qa_comments")
    .insert({ item_id: itemId, body: body.trim(), author_id: auth.user?.id })
    .select("id")
    .single();
  if (error) return failure(error, "You can't comment on this item.");
  refresh(projectId);
  return { message: "Comment added.", commentId: data.id };
}

export type Activity = {
  id: string;
  type: "comment" | "event";
  kind: string; // event kind, or "comment"
  who: string;
  at: string;
  body: string | null; // comment text
  oldValue: string | null;
  newValue: string | null;
  photoId: string | null;
};

// The item's comments and history, newest last.
export async function loadItemActivity(itemId: string): Promise<Activity[]> {
  const supabase = await createClient();
  const [{ data: comments }, { data: events }] = await Promise.all([
    supabase.from("qa_comments").select("id, body, created_at, profiles(full_name, email)").eq("item_id", itemId),
    supabase
      .from("qa_events")
      .select("id, kind, old_value, new_value, photo_id, created_at, profiles(full_name, email)")
      .eq("item_id", itemId),
  ]);
  const name = (p: { full_name: string; email: string | null } | null) => p?.full_name || p?.email || "System";
  return [
    ...(comments ?? []).map((c) => ({
      id: c.id,
      type: "comment" as const,
      kind: "comment",
      who: name(one(c.profiles)),
      at: c.created_at,
      body: c.body,
      oldValue: null,
      newValue: null,
      photoId: null,
    })),
    ...(events ?? []).map((e) => ({
      id: e.id,
      type: "event" as const,
      kind: e.kind,
      who: name(one(e.profiles)),
      at: e.created_at,
      body: null,
      oldValue: e.old_value,
      newValue: e.new_value,
      photoId: e.photo_id,
    })),
  ].sort((a, b) => a.at.localeCompare(b.at));
}

// --- Editing a live sheet (admins and construction managers) -----------------

const MANAGERS_ONLY = "Only admins and construction managers can edit this sheet.";

export async function updateSheetDetails(projectId: string, sheetId: string, _prev: FormState, formData: FormData): Promise<FormState> {
  const name = text(formData, "name");
  if (!name) return { error: "Give the sheet a name." };
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("qa_sheets")
    .update({
      name,
      level_zone: text(formData, "level_zone"),
      project_trade_id: text(formData, "project_trade_id"),
      assigned_to: text(formData, "assigned_to"),
    })
    .eq("id", sheetId)
    .select("id");
  if (error) return failure(error, MANAGERS_ONLY);
  if (!data?.length) return { error: MANAGERS_ONLY };
  refresh(projectId);
  return { message: "Sheet details saved." };
}

export async function addSection(projectId: string, sheetId: string, title: string): Promise<FormState> {
  if (!title.trim()) return { error: "Give the section a title." };
  const supabase = await createClient();
  const { data: last } = await supabase
    .from("qa_sections")
    .select("position")
    .eq("sheet_id", sheetId)
    .order("position", { ascending: false })
    .limit(1)
    .maybeSingle();
  const { error } = await supabase
    .from("qa_sections")
    .insert({ sheet_id: sheetId, title: title.trim(), position: (last?.position ?? 0) + 1 });
  if (error) return failure(error, MANAGERS_ONLY);
  refresh(projectId);
  return { message: "Section added." };
}

export async function renameSection(projectId: string, sectionId: string, title: string): Promise<FormState> {
  if (!title.trim()) return { error: "Give the section a title." };
  const supabase = await createClient();
  const { data, error } = await supabase.from("qa_sections").update({ title: title.trim() }).eq("id", sectionId).select("id");
  if (error || !data?.length) return { error: MANAGERS_ONLY };
  refresh(projectId);
  return { message: "Saved." };
}

// Swaps a section (or item) with its neighbour.
async function swapPositions(table: "qa_sections" | "qa_items", a: { id: string; position: number }, b: { id: string; position: number }) {
  const supabase = await createClient();
  const first = await supabase.from(table).update({ position: b.position }).eq("id", a.id).select("id");
  if (first.error || !first.data?.length) return first.error ? failure(first.error, MANAGERS_ONLY) : { error: MANAGERS_ONLY };
  const second = await supabase.from(table).update({ position: a.position }).eq("id", b.id).select("id");
  if (second.error || !second.data?.length) return second.error ? failure(second.error, MANAGERS_ONLY) : { error: MANAGERS_ONLY };
  return null;
}

export async function moveSection(projectId: string, sheetId: string, sectionId: string, direction: -1 | 1): Promise<FormState> {
  const supabase = await createClient();
  const { data } = await supabase.from("qa_sections").select("id, position").eq("sheet_id", sheetId).is("removed_at", null).order("position");
  const list = data ?? [];
  const index = list.findIndex((s) => s.id === sectionId);
  const other = list[index + direction];
  if (index < 0 || !other) return {};
  const failed = await swapPositions("qa_sections", list[index], other);
  if (failed) return failed;
  refresh(projectId);
  return {};
}

// Removes a section and its items. Nothing is deleted: it's hidden and logged.
export async function removeSection(projectId: string, sectionId: string): Promise<FormState> {
  const supabase = await createClient();
  const now = new Date().toISOString();
  const { error: itemsError } = await supabase.from("qa_items").update({ removed_at: now }).eq("section_id", sectionId).is("removed_at", null);
  if (itemsError) return failure(itemsError, MANAGERS_ONLY);
  const { data, error } = await supabase.from("qa_sections").update({ removed_at: now }).eq("id", sectionId).select("id");
  if (error || !data?.length) return { error: MANAGERS_ONLY };
  refresh(projectId);
  return { message: "Section removed." };
}

export type ItemFields = { title: string; requirement: string; source: string; is_hold_point: boolean };

export async function addItem(projectId: string, sheetId: string, sectionId: string, fields: ItemFields): Promise<FormState> {
  if (!fields.title.trim()) return { error: "Say what's checked." };
  const supabase = await createClient();
  const { data: last } = await supabase
    .from("qa_items")
    .select("position")
    .eq("section_id", sectionId)
    .order("position", { ascending: false })
    .limit(1)
    .maybeSingle();
  const { error } = await supabase.from("qa_items").insert({
    section_id: sectionId,
    sheet_id: sheetId,
    project_id: projectId,
    title: fields.title.trim(),
    requirement: fields.requirement.trim() || null,
    source: fields.source.trim() || null,
    is_hold_point: fields.is_hold_point,
    position: (last?.position ?? 0) + 1,
  });
  if (error) return failure(error, MANAGERS_ONLY);
  refresh(projectId);
  return { message: "Item added." };
}

export async function editItem(projectId: string, itemId: string, fields: ItemFields): Promise<FormState> {
  if (!fields.title.trim()) return { error: "Say what's checked." };
  return updateItem(
    projectId,
    itemId,
    {
      title: fields.title.trim(),
      requirement: fields.requirement.trim() || null,
      source: fields.source.trim() || null,
      is_hold_point: fields.is_hold_point,
    },
    MANAGERS_ONLY,
  );
}

export async function removeItem(projectId: string, itemId: string): Promise<FormState> {
  return updateItem(projectId, itemId, { removed_at: new Date().toISOString() }, MANAGERS_ONLY);
}

export async function moveItem(projectId: string, sectionId: string, itemId: string, direction: -1 | 1): Promise<FormState> {
  const supabase = await createClient();
  const { data } = await supabase.from("qa_items").select("id, position").eq("section_id", sectionId).is("removed_at", null).order("position");
  const list = data ?? [];
  const index = list.findIndex((i) => i.id === itemId);
  const other = list[index + direction];
  if (index < 0 || !other) return {};
  const failed = await swapPositions("qa_items", list[index], other);
  if (failed) return failed;
  refresh(projectId);
  return {};
}
