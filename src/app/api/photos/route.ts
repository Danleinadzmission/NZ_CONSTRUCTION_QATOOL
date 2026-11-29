import { NextResponse, type NextRequest } from "next/server";
import { one } from "@/lib/rows";
import { PHOTO_BUCKET, photoPath } from "@/lib/photos/paths";
import { type CommonMeta, bad, evidence, insertError, isUuid, personName, readFiles, readMeta, uploadFiles } from "@/lib/photos/upload";
import { createClient } from "@/lib/supabase/server";

// Uploads one photo of a QA item (stamped, original and thumbnail). Everything runs
// as the logged-in person, so RLS and the storage policies decide what's allowed.
// Safe to call again for the same photo id: retries reuse what's already saved.

type Meta = CommonMeta & { itemId: string; commentId: string | null; tradeId: string | null };

export async function POST(request: NextRequest) {
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return bad("Log in again to upload photos.", 401);

  const form = await request.formData();
  const meta = readMeta<Meta>(form.get("meta"));
  if (!meta || !isUuid(meta.itemId) || (meta.commentId !== null && !isUuid(meta.commentId)) || (meta.tradeId !== null && !isUuid(meta.tradeId))) {
    return bad("The photo details are missing or invalid.");
  }
  const files = readFiles(form, ["stamped", "original", "thumb"]);
  if (!files) return bad("A photo file is missing or too big.");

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
    const { error } = await supabase.from("qa_photos").insert({
      id: meta.id,
      item_id: item.id,
      sheet_id: item.sheet_id,
      project_id: item.project_id,
      company_id: project.company_id,
      comment_id: meta.commentId,
      project_trade_id: meta.tradeId,
      ...evidence(meta, { projectName: project.name, personName: await personName(supabase, auth.user.id), userId: auth.user.id }),
      stamped_path: paths.stamped,
      original_path: paths.original,
      thumb_path: paths.thumb,
    });
    if (error) return insertError(error, "item");
  } else if (existing.uploaded_by !== auth.user.id) {
    return bad("That photo belongs to someone else.", 409);
  }

  const failed = await uploadFiles(supabase, PHOTO_BUCKET, paths, files);
  if (failed) return failed;

  const { error: readyError } = await supabase.from("qa_photos").update({ status: "ready" }).eq("id", meta.id);
  if (readyError) return bad(`Couldn't finish saving the photo: ${readyError.message}`, 500);
  return NextResponse.json({ id: meta.id, status: "ready" });
}
