"use server";

import { revalidatePath } from "next/cache";
import { sendEmailsSoon } from "@/lib/jobs/soon";
import { DEFECT_PRIORITIES, type DefectPriority, type DefectStatus } from "@/lib/defects/rules";
import { one } from "@/lib/rows";
import { createClient } from "@/lib/supabase/server";
import type { FormState } from "@/lib/types";

// Everything here runs as the logged-in person: RLS, the guard triggers and
// set_defect_status decide what's allowed.

function refresh(projectId: string) {
  revalidatePath(`/projects/${projectId}`, "layout");
  revalidatePath("/tasks");
}

function failure(error: { code?: string; message: string }, fallback: string): FormState {
  if (error.code === "P0001") return { error: error.message };
  if (error.code === "42501") return { error: fallback };
  return { error: error.message };
}

const clean = (v: string | null | undefined) => (v && v.trim() ? v.trim() : null);
const isDay = (v: string | null | undefined): v is string => Boolean(v && /^\d{4}-\d{2}-\d{2}$/.test(v));

export type DefectFields = {
  description: string;
  tradeId: string;
  level: string | null;
  zone: string | null;
  priority: DefectPriority;
  dueDate: string | null;
  walkId: string | null;
  qaItemId: string | null;
  qaSheetId?: string | null; // optional link to a QA sheet (set from the item when there is one)
};

function checkFields(fields: DefectFields): string | null {
  if (!fields.description.trim()) return "Add a short description.";
  if (!fields.tradeId) return "Pick the trade it's for.";
  if (!DEFECT_PRIORITIES.includes(fields.priority)) return "Pick a priority.";
  if (fields.dueDate && !isDay(fields.dueDate)) return "That due date isn't a date.";
  return null;
}

// Logs a defect. The id comes from the browser, so saving again (on weak signal)
// doesn't make a second copy. QA photos are linked, not copied.
export async function logDefect(
  projectId: string,
  id: string,
  fields: DefectFields,
  linkPhotoIds: string[] = [],
): Promise<FormState & { number?: number }> {
  const problem = checkFields(fields);
  if (problem) return { error: problem };
  const supabase = await createClient();
  const { error } = await supabase.from("defects").insert({
    id,
    project_id: projectId,
    description: fields.description.trim(),
    project_trade_id: fields.tradeId,
    level: clean(fields.level),
    zone: clean(fields.zone),
    priority: fields.priority,
    due_date: fields.dueDate || null,
    walk_id: fields.walkId,
    qa_item_id: fields.qaItemId,
    qa_sheet_id: fields.qaItemId ? null : (fields.qaSheetId ?? null),
  });
  if (error && error.code !== "23505") return failure(error, "Only site staff can log defects.");

  if (linkPhotoIds.length) {
    const { error: linkError } = await supabase
      .from("defect_photo_links")
      .upsert(linkPhotoIds.map((photo) => ({ defect_id: id, qa_photo_id: photo })), { onConflict: "defect_id,qa_photo_id", ignoreDuplicates: true });
    if (linkError) return { error: `Defect saved, but its QA photos couldn't be linked: ${linkError.message}` };
  }
  const { data } = await supabase.from("defects").select("number").eq("id", id).single();
  refresh(projectId);
  return { message: `Defect #${data?.number} logged.`, number: data?.number };
}

export async function updateDefect(projectId: string, defectId: string, fields: DefectFields): Promise<FormState> {
  const problem = checkFields(fields);
  if (problem) return { error: problem };
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("defects")
    .update({
      description: fields.description.trim(),
      project_trade_id: fields.tradeId,
      level: clean(fields.level),
      zone: clean(fields.zone),
      priority: fields.priority,
      due_date: fields.dueDate || null,
      walk_id: fields.walkId,
    })
    .eq("id", defectId)
    .select("id");
  if (error) return failure(error, "Only site staff can edit defects.");
  if (!data?.length) return { error: "Only site staff can edit defects." };
  refresh(projectId);
  return { message: "Saved." };
}

export async function setDefectStatus(
  projectId: string,
  defectId: string,
  status: DefectStatus,
  note: string | null,
  fixPhotoId: string | null = null,
): Promise<FormState> {
  const supabase = await createClient();
  const { error } = await supabase.rpc("set_defect_status", {
    target_defect_id: defectId,
    new_status: status,
    status_note: clean(note),
    fix_photo_id: fixPhotoId,
  });
  if (error) return failure(error, "You can't change this defect.");
  refresh(projectId);
  const done = { open: "Reopened.", fixed: "Marked fixed.", closed: "Closed." }[status];
  return { message: done };
}

export async function removeDefect(projectId: string, defectId: string, reason: string): Promise<FormState> {
  if (!reason.trim()) return { error: "Say why it's being removed." };
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("defects")
    .update({ removed_at: new Date().toISOString(), removed_reason: reason.trim() })
    .eq("id", defectId)
    .select("id");
  if (error) return failure(error, "Only site staff can remove defects.");
  if (!data?.length) return { error: "Only site staff can remove defects." };
  refresh(projectId);
  return { message: "Defect removed. It stays in the record." };
}

export async function removeDefectPhoto(projectId: string, photoId: string, reason: string): Promise<FormState> {
  if (!reason.trim()) return { error: "Say why it's being removed." };
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("defect_photos")
    .update({ removed_at: new Date().toISOString(), removed_reason: reason.trim() })
    .eq("id", photoId)
    .select("id");
  if (error) return failure(error, "Only site staff can remove photos.");
  if (!data?.length) return { error: "Only site staff can remove photos." };
  refresh(projectId);
  return { message: "Photo removed." };
}

export async function addDefectComment(projectId: string, defectId: string, body: string): Promise<FormState> {
  if (!body.trim()) return { error: "Write a comment first." };
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  const { error } = await supabase.from("defect_comments").insert({ defect_id: defectId, body: body.trim(), author_id: auth.user?.id });
  if (error) return failure(error, "You can't comment on this defect.");
  refresh(projectId);
  return { message: "Comment added." };
}

export type DefectActivity = {
  id: string;
  type: "comment" | "event";
  kind: string;
  who: string;
  at: string;
  body: string | null;
  field: string | null;
  oldValue: string | null;
  newValue: string | null;
  note: string | null;
  photoId: string | null;
};

// The defect's comments and history, oldest first.
export async function loadDefectActivity(defectId: string): Promise<DefectActivity[]> {
  const supabase = await createClient();
  const [{ data: comments }, { data: events }] = await Promise.all([
    supabase.from("defect_comments").select("id, body, created_at, profiles(full_name, email)").eq("defect_id", defectId),
    supabase
      .from("defect_events")
      .select("id, kind, field, old_value, new_value, note, photo_id, created_at, profiles(full_name, email)")
      .eq("defect_id", defectId),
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
      field: null,
      oldValue: null,
      newValue: null,
      note: null,
      photoId: null,
    })),
    ...(events ?? []).map((e) => ({
      id: e.id,
      type: "event" as const,
      kind: e.kind,
      who: name(one(e.profiles)),
      at: e.created_at,
      body: null,
      field: e.field,
      oldValue: e.old_value,
      newValue: e.new_value,
      note: e.note,
      photoId: e.photo_id,
    })),
  ].sort((a, b) => a.at.localeCompare(b.at));
}

// --- Walks -------------------------------------------------------------------

export async function startWalk(projectId: string, name: string): Promise<FormState & { walkId?: string }> {
  if (!name.trim()) return { error: "Give the walk a name." };
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  // One walk on the go per person: starting a new one ends the last.
  await supabase
    .from("defect_walks")
    .update({ ended_at: new Date().toISOString() })
    .eq("project_id", projectId)
    .eq("started_by", auth.user?.id ?? "")
    .is("ended_at", null);
  const { data, error } = await supabase.from("defect_walks").insert({ project_id: projectId, name: name.trim() }).select("id").single();
  if (error) return failure(error, "Only site staff can start a walk.");
  refresh(projectId);
  return { message: "Walk started.", walkId: data.id };
}

export async function endWalk(projectId: string, walkId: string): Promise<FormState> {
  const supabase = await createClient();
  const { error } = await supabase.from("defect_walks").update({ ended_at: new Date().toISOString() }).eq("id", walkId);
  if (error) return failure(error, "Only site staff can end a walk.");
  refresh(projectId);
  return { message: "Walk ended." };
}

// --- Sending each trade their list --------------------------------------------

export type SendResult = { trade_id: string; company: string; trade: string; status: "sent" | "skipped"; reason: string | null; count: number };

// One trade (tradeIds = [id]) or every trade with something to send (null).
export async function sendDefectLists(
  projectId: string,
  tradeIds: string[] | null,
  openOnly: boolean,
): Promise<FormState & { results?: SendResult[] }> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("send_defect_lists", {
    target_project_id: projectId,
    target_trade_ids: tradeIds,
    only_open: openOnly,
  });
  if (error) return failure(error, "Only site staff can send defect lists.");
  const results = (data ?? []) as SendResult[];
  sendEmailsSoon();
  refresh(projectId);
  const sent = results.filter((r) => r.status === "sent");
  const skipped = results.filter((r) => r.status === "skipped");
  const why = (r: SendResult) => (r.reason === "no_email" ? "no email address on its trade list entry" : "nothing open");
  const parts = [
    sent.length
      ? `Sent to ${sent.length === 1 ? sent[0].company : `${sent.length} trades`} (${sent.reduce((n, r) => n + r.count, 0)} defects).`
      : "Nothing sent.",
    ...skipped.map((r) => `${r.company} skipped: ${why(r)}.`),
  ];
  return sent.length ? { message: parts.join(" "), results } : { error: parts.join(" "), results };
}
