import { NextResponse, type NextRequest } from "next/server";
import { one } from "@/lib/rows";
import { DEFECT_PHOTO_BUCKET, defectPhotoPath } from "@/lib/photos/paths";
import { type CommonMeta, bad, evidence, insertError, isUuid, personName, readFiles, readMeta, uploadFiles } from "@/lib/photos/upload";
import { createClient } from "@/lib/supabase/server";

// Uploads one photo of a defect: stamped, original and thumbnail, plus the
// marked-up copy if it has markup. Runs as the logged-in person, so RLS and the
// storage policies decide what's allowed (staff add photos; the trade adds fix
// photos). Safe to call again for the same photo id.

type Meta = CommonMeta & { defectId: string; purpose: "logged" | "fix"; markup: unknown };

// Markup is a short list of shapes in 0–1 coordinates. Anything else is dropped.
function cleanMarkup(markup: unknown): unknown[] | null {
  if (!Array.isArray(markup) || markup.length === 0) return null;
  return JSON.stringify(markup).length <= 50_000 ? markup : null;
}

export async function POST(request: NextRequest) {
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return bad("Log in again to upload photos.", 401);

  const form = await request.formData();
  const meta = readMeta<Meta>(form.get("meta"));
  if (!meta || !isUuid(meta.defectId) || (meta.purpose !== "logged" && meta.purpose !== "fix")) {
    return bad("The photo details are missing or invalid.");
  }
  const files = readFiles(form, ["stamped", "original", "thumb"], ["marked"]);
  if (!files) return bad("A photo file is missing or too big.");

  // The defect, as this person sees it (RLS).
  const { data: defect } = await supabase
    .from("defects")
    .select("id, project_id, company_id, projects(name)")
    .eq("id", meta.defectId)
    .maybeSingle();
  const project = one(defect?.projects);
  if (!defect || !project) return bad("That defect doesn't exist, or you can't add photos to it.", 404);

  const ids = { companyId: defect.company_id, projectId: defect.project_id, defectId: defect.id, photoId: meta.id };
  const paths: Record<string, string> = {
    stamped: defectPhotoPath(ids, "stamped"),
    original: defectPhotoPath(ids, "original"),
    thumb: defectPhotoPath(ids, "thumb"),
  };
  if (files.marked) paths.marked = defectPhotoPath(ids, "marked");

  const { data: existing } = await supabase.from("defect_photos").select("id, status, uploaded_by").eq("id", meta.id).maybeSingle();
  if (existing?.status === "ready") return NextResponse.json({ id: meta.id, status: "ready" });

  if (!existing) {
    const { error } = await supabase.from("defect_photos").insert({
      id: meta.id,
      defect_id: defect.id,
      project_id: defect.project_id,
      company_id: defect.company_id,
      purpose: meta.purpose,
      ...evidence(meta, { projectName: project.name, personName: await personName(supabase, auth.user.id), userId: auth.user.id }),
      stamped_path: paths.stamped,
      original_path: paths.original,
      thumb_path: paths.thumb,
      marked_path: paths.marked ?? null,
      markup: files.marked ? cleanMarkup(meta.markup) : null,
    });
    if (error) return insertError(error, "defect");
  } else if (existing.uploaded_by !== auth.user.id) {
    return bad("That photo belongs to someone else.", 409);
  }

  const failed = await uploadFiles(supabase, DEFECT_PHOTO_BUCKET, paths, files);
  if (failed) return failed;

  const { error: readyError } = await supabase.from("defect_photos").update({ status: "ready" }).eq("id", meta.id);
  if (readyError) return bad(`Couldn't finish saving the photo: ${readyError.message}`, 500);
  return NextResponse.json({ id: meta.id, status: "ready" });
}
