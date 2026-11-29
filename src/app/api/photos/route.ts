import { NextResponse, type NextRequest } from "next/server";
import { one } from "@/lib/rows";
import { PHOTO_BUCKET, photoPath } from "@/lib/photos/paths";
import { type PhotoLocation, resolveTakenAt, stampText } from "@/lib/photos/stamp";
import { createClient } from "@/lib/supabase/server";

// Uploads one photo (stamped, original and thumbnail). Everything runs as the
// logged-in person, so RLS and the storage policies decide what's allowed.
// Safe to call again for the same photo id: retries reuse what's already saved.

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_FILE_BYTES = 5 * 1024 * 1024;

type Meta = {
  id: string;
  itemId: string;
  commentId: string | null;
  tradeId: string | null;
  takenAt: string;
  takenAtSource: "exif" | "upload"; // where the browser got the time from
  location: PhotoLocation;
  width: number;
  height: number;
};

function bad(message: string, status = 400) {
  return NextResponse.json({ error: message }, { status });
}

function readMeta(raw: FormDataEntryValue | null): Meta | null {
  if (typeof raw !== "string") return null;
  try {
    const m = JSON.parse(raw) as Meta;
    if (!UUID.test(m.id) || !UUID.test(m.itemId)) return null;
    if (m.commentId !== null && !UUID.test(m.commentId)) return null;
    if (m.tradeId !== null && !UUID.test(m.tradeId)) return null;
    if (Number.isNaN(new Date(m.takenAt).getTime())) return null;
    const loc = m.location;
    if (loc.status === "ok") {
      if (Math.abs(loc.latitude) > 90 || Math.abs(loc.longitude) > 180) return null;
    } else if (loc.status !== "denied" && loc.status !== "unavailable") {
      return null;
    }
    return m;
  } catch {
    return null;
  }
}

export async function POST(request: NextRequest) {
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return bad("Log in again to upload photos.", 401);

  const form = await request.formData();
  const meta = readMeta(form.get("meta"));
  if (!meta) return bad("The photo details are missing or invalid.");
  const files = { stamped: form.get("stamped"), original: form.get("original"), thumb: form.get("thumb") };
  for (const file of Object.values(files)) {
    if (!(file instanceof Blob) || file.size === 0 || file.size > MAX_FILE_BYTES) return bad("A photo file is missing or too big.");
  }

  // The item, as this person sees it (RLS). Its project and company come from here, not the browser.
  const { data: item } = await supabase
    .from("qa_items")
    .select("id, sheet_id, project_id, projects(name, company_id)")
    .eq("id", meta.itemId)
    .maybeSingle();
  const project = one(item?.projects);
  if (!item || !project) return bad("That item doesn't exist, or you can't add photos to it.", 404);

  const ids = { companyId: project.company_id, projectId: item.project_id, itemId: item.id, photoId: meta.id };
  const paths = {
    stamped: photoPath(ids, "stamped"),
    original: photoPath(ids, "original"),
    thumb: photoPath(ids, "thumb"),
  };

  const { data: existing } = await supabase.from("qa_photos").select("id, status, uploaded_by").eq("id", meta.id).maybeSingle();
  if (existing?.status === "ready") return NextResponse.json({ id: meta.id, status: "ready" });

  if (!existing) {
    // Who took it and where come from the server. The stamp text is rebuilt here
    // with the same function the browser used to draw it.
    const { data: profile } = await supabase.from("profiles").select("full_name, email").eq("id", auth.user.id).single();
    const personName = profile?.full_name || profile?.email || "Unknown";
    const now = new Date();
    const resolved = resolveTakenAt(new Date(meta.takenAt), now);
    const takenAt = resolved.takenAt;
    // Only call it the photo's own time if the browser read it from the photo and it's believable.
    const source = resolved.source === "exif" && meta.takenAtSource === "exif" ? "exif" : "upload";
    const location = meta.location;

    const { error } = await supabase.from("qa_photos").insert({
      id: meta.id,
      item_id: item.id,
      sheet_id: item.sheet_id,
      project_id: item.project_id,
      company_id: project.company_id,
      comment_id: meta.commentId,
      project_trade_id: meta.tradeId,
      taken_at: takenAt.toISOString(),
      taken_at_source: source,
      uploaded_by: auth.user.id,
      latitude: location.status === "ok" ? location.latitude : null,
      longitude: location.status === "ok" ? location.longitude : null,
      accuracy_m: location.status === "ok" ? location.accuracy : null,
      location_status: location.status,
      stamp_text: stampText({ takenAt, location, projectName: project.name, personName }),
      stamped_path: paths.stamped,
      original_path: paths.original,
      thumb_path: paths.thumb,
      width: Math.round(meta.width) || null,
      height: Math.round(meta.height) || null,
    });
    if (error) {
      if (error.code === "42501") return bad("You can't add photos to this item.", 403);
      if (error.code === "P0001") return bad(error.message);
      if (error.code === "23505") return bad("That photo belongs to someone else.", 409);
      return bad(`Couldn't save the photo: ${error.message}`, 500);
    }
  } else if (existing.uploaded_by !== auth.user.id) {
    return bad("That photo belongs to someone else.", 409);
  }

  // Upload the three files. One that's already there (from an earlier try) is fine.
  for (const [variant, file] of Object.entries(files)) {
    const { error } = await supabase.storage
      .from(PHOTO_BUCKET)
      .upload(paths[variant as keyof typeof paths], file as Blob, { contentType: "image/jpeg", upsert: false });
    if (error && !/exists|duplicate/i.test(error.message)) {
      return bad(`Upload failed, will retry: ${error.message}`, 502);
    }
  }

  const { error: readyError } = await supabase.from("qa_photos").update({ status: "ready" }).eq("id", meta.id);
  if (readyError) return bad(`Couldn't finish saving the photo: ${readyError.message}`, 500);
  return NextResponse.json({ id: meta.id, status: "ready" });
}
