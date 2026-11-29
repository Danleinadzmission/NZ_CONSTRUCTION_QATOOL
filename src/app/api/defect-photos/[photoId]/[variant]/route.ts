import { type NextRequest } from "next/server";
import { DEFECT_PHOTO_BUCKET, DEFECT_PHOTO_VARIANTS, type DefectPhotoVariant } from "@/lib/photos/paths";
import { createClient } from "@/lib/supabase/server";

// Streams a defect photo, after checking (via RLS and the storage policies) that
// this person can see its defect. "full" is the marked-up copy if there is one.
export async function GET(_request: NextRequest, { params }: RouteContext<"/api/defect-photos/[photoId]/[variant]">) {
  const { photoId, variant } = await params;
  if (!DEFECT_PHOTO_VARIANTS.includes(variant as DefectPhotoVariant)) return new Response("Not found", { status: 404 });

  const supabase = await createClient();
  const { data: photo } = await supabase
    .from("defect_photos")
    .select("stamped_path, original_path, thumb_path, marked_path")
    .eq("id", photoId)
    .maybeSingle();
  if (!photo) return new Response("Not found", { status: 404 });

  const path = {
    full: photo.marked_path ?? photo.stamped_path,
    stamped: photo.stamped_path,
    original: photo.original_path,
    thumb: photo.thumb_path,
    marked: photo.marked_path,
  }[variant as DefectPhotoVariant];
  if (!path) return new Response("Not found", { status: 404 });
  const { data: file, error } = await supabase.storage.from(DEFECT_PHOTO_BUCKET).download(path);
  if (error || !file) return new Response("Not found", { status: 404 });

  return new Response(file, {
    headers: { "Content-Type": "image/jpeg", "Cache-Control": "private, max-age=86400, immutable" },
  });
}
