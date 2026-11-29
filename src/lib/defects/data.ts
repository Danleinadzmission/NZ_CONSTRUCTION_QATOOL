import "server-only";
import { cache } from "react";
import { getProjectAccess } from "../data";
import { defectPhotoUrl, photoUrl } from "../photos/paths";
import { one } from "../rows";
import { createClient } from "../supabase/server";
import type { DefectPriority, DefectRole, DefectStatus } from "./rules";

export type Defect = {
  id: string;
  number: number;
  description: string;
  project_trade_id: string;
  level: string | null;
  zone: string | null;
  qa_item_id: string | null;
  qa_sheet_id: string | null;
  walk_id: string | null;
  priority: DefectPriority;
  due_date: string | null;
  status: DefectStatus;
  status_changed_at: string | null;
  created_by: string | null;
  created_at: string;
};

// A photo shown on a defect: its own (logged or fix), or one linked from a QA item.
export type DefectPhoto = {
  id: string;
  defect_id: string;
  kind: "logged" | "fix" | "qa";
  stamp_text: string;
  taken_at: string;
  uploaded_by: string;
  marked: boolean;
  src: string; // full size (marked-up if it has markup)
  thumb: string;
};

export type DefectWalk = { id: string; name: string; started_by: string | null; started_at: string; ended_at: string | null };

export type DefectSend = {
  id: string;
  project_trade_id: string;
  kind: "manual" | "reminder";
  sent_by_name: string | null;
  sent_at: string;
  defect_count: number;
  open_only: boolean;
};

export const DEFECT_COLUMNS =
  "id, number, description, project_trade_id, level, zone, qa_item_id, qa_sheet_id, walk_id, priority, due_date, status, status_changed_at, created_by, created_at";

// Staff, the trade it's for (a subcontractor), or read-only.
export const getDefectRole = cache(async (projectId: string): Promise<{ role: DefectRole; myTradeId: string | null }> => {
  const access = await getProjectAccess(projectId);
  if (access.isStaff) return { role: "staff", myTradeId: null };
  const supabase = await createClient();
  const [{ data: role }, { data: trade }] = await Promise.all([
    supabase.rpc("my_project_role", { target_project_id: projectId }),
    supabase.rpc("my_project_trade_id", { target_project_id: projectId }),
  ]);
  return role === "subcontractor" && trade ? { role: "trade", myTradeId: trade as string } : { role: "viewer", myTradeId: null };
});

const name = (p: { full_name: string; email: string | null } | null | undefined) => p?.full_name || p?.email || null;

// Everything the Defects page shows. RLS limits it to what this person may see
// (a subcontractor only gets their own trade's defects).
export async function getDefectsData(projectId: string) {
  const supabase = await createClient();
  const [{ data: defects }, { data: photos }, { data: links }, { data: walks }, { data: sends }] = await Promise.all([
    supabase.from("defects").select(DEFECT_COLUMNS).eq("project_id", projectId).is("removed_at", null).order("number"),
    supabase
      .from("defect_photos")
      .select("id, defect_id, purpose, stamp_text, taken_at, uploaded_by, marked_path")
      .eq("project_id", projectId)
      .eq("status", "ready")
      .is("removed_at", null)
      .order("taken_at"),
    supabase
      .from("defect_photo_links")
      .select("defect_id, qa_photos(id, stamp_text, taken_at, uploaded_by, status, removed_at)")
      .order("linked_at"),
    supabase.from("defect_walks").select("id, name, started_by, started_at, ended_at").eq("project_id", projectId).order("started_at", { ascending: false }),
    supabase
      .from("defect_list_sends")
      .select("id, project_trade_id, kind, sent_at, defect_count, open_only, profiles(full_name, email)")
      .eq("project_id", projectId)
      .order("sent_at", { ascending: false }),
  ]);

  const shown = new Set((defects ?? []).map((d) => d.id));
  const allPhotos: DefectPhoto[] = [
    ...(photos ?? []).map((p) => ({
      id: p.id,
      defect_id: p.defect_id,
      kind: p.purpose as "logged" | "fix",
      stamp_text: p.stamp_text,
      taken_at: p.taken_at,
      uploaded_by: p.uploaded_by,
      marked: Boolean(p.marked_path),
      src: defectPhotoUrl(p.id, "full"),
      thumb: defectPhotoUrl(p.id, "thumb"),
    })),
    ...(links ?? []).flatMap((l) => {
      const q = one(l.qa_photos);
      if (!q || q.status !== "ready" || q.removed_at) return [];
      return [
        {
          id: q.id,
          defect_id: l.defect_id,
          kind: "qa" as const,
          stamp_text: q.stamp_text,
          taken_at: q.taken_at,
          uploaded_by: q.uploaded_by,
          marked: false,
          src: photoUrl(q.id, "stamped"),
          thumb: photoUrl(q.id, "thumb"),
        },
      ];
    }),
  ].filter((p) => shown.has(p.defect_id));

  return {
    defects: (defects ?? []) as Defect[],
    photos: allPhotos,
    walks: (walks ?? []) as DefectWalk[],
    sends: (sends ?? []).map((s) => ({
      id: s.id,
      project_trade_id: s.project_trade_id,
      kind: s.kind as "manual" | "reminder",
      sent_by_name: name(one(s.profiles)),
      sent_at: s.sent_at,
      defect_count: s.defect_count,
      open_only: s.open_only,
    })) as DefectSend[],
  };
}

// For "Create defect from this item": the item's title, trade, the sheet's level
// and its photos, as this person sees them.
export async function getQaItemForDefect(itemId: string) {
  const supabase = await createClient();
  const { data: item } = await supabase
    .from("qa_items")
    .select("id, project_id, title, trade_id, assigned_trade_id, status, qa_sheets(name, level_zone)")
    .eq("id", itemId)
    .maybeSingle();
  if (!item) return null;
  const { data: photos } = await supabase
    .from("qa_photos")
    .select("id, stamp_text")
    .eq("item_id", itemId)
    .eq("status", "ready")
    .is("removed_at", null)
    .order("taken_at");
  const sheet = one(item.qa_sheets);
  return {
    id: item.id,
    projectId: item.project_id,
    title: item.title,
    tradeId: (item.trade_id ?? item.assigned_trade_id) as string | null,
    sheetName: sheet?.name ?? "",
    level: sheet?.level_zone ?? null,
    photos: (photos ?? []).map((p) => ({ id: p.id, thumb: photoUrl(p.id, "thumb") })),
  };
}
